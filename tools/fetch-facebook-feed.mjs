#!/usr/bin/env node
/* =====================================================================
   Backyard Honey - fetch the latest Facebook Page posts into the site.

   Run by .github/workflows/facebook-feed.yml about once an hour.
   It saves:  feed/feed.json   (the post list the gallery reads)
              feed/media/      (a copy of each photo and video cover)
   Videos play in the site's pop-up through Facebook's own player, so no video
   files are stored on the site.

   Needs two repository secrets (see FACEBOOK-FEED-SETUP):
     FB_PAGE_ID     the numeric ID of the Facebook Page
     FB_PAGE_TOKEN  a long-lived Page access token
   The token is only ever used here, on GitHub's servers. It is never put
   into the website.
   ===================================================================== */

import { mkdir, readFile, writeFile, readdir, unlink, stat, rename } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FEED_DIR = path.join(ROOT, 'feed');
const MEDIA_DIR = path.join(FEED_DIR, 'media');
const FEED_FILE = path.join(FEED_DIR, 'feed.json');

const PAGE_ID = (process.env.FB_PAGE_ID || '').trim();
const TOKEN = (process.env.FB_PAGE_TOKEN || '').trim();
const GRAPH = (process.env.FB_GRAPH_BASE || 'https://graph.facebook.com').replace(/\/$/, '');
const VERSION = process.env.FB_API_VERSION || 'v25.0';

const MAX_POSTS = Number(process.env.FEED_MAX_POSTS || 16);            // posts kept on the site
// Set FEED_COPY_VIDEOS to 'true' in the workflow to copy short videos onto the site instead of using Facebook's player
const COPY_VIDEOS = process.env.FEED_COPY_VIDEOS === 'true';
const MAX_DOWNLOAD_MB = Number(process.env.FEED_MAX_DOWNLOAD_MB || 150); // biggest video we will fetch to shrink
const MAX_HOSTED_MB = Number(process.env.FEED_MAX_HOSTED_MB || 20);      // biggest video kept on the site
const MAX_HOSTED_MINUTES = Number(process.env.FEED_MAX_HOSTED_MINUTES || 6);

/* ---------------------------------------------------------------------
   Stock status from your posts.
   The newest post that mentions stock decides what the website shows.
   Most reliable: put one of these hashtags in the post
       #instock    #lastfew    #soldout
   Plain wording is also recognised (lists below). Add or remove phrases
   here if the site ever reads a post the wrong way.
   --------------------------------------------------------------------- */
const STOCK_WORDS = {
    'sold-out': [/#sold ?out\b/i, /\bsold out\b/i, /\bout of stock\b/i, /\b(not|no longer|isn't|aren't) in stock\b/i, /\ball gone\b/i],
    'low': [/#last ?few\b/i, /\blast few\b/i, /\b(only )?a few (jars )?left\b/i, /\blow (on )?stock\b/i, /\brunning low\b/i, /\bnearly (all )?gone\b/i],
    'in-stock': [/#in ?stock\b/i, /\bback in stock\b/i, /\bin stock\b/i, /\bnow available\b/i, /\bavailable now\b/i, /\bjars available\b/i, /\bjars ready\b/i],
};
const STOCK_FILE = path.join(FEED_DIR, 'status.js');

/** Which stock level a post announces, or null if it doesn't mention stock. */
export function stockFromText(text) {
    if (typeof text !== 'string' || !text) return null;
    // A hashtag is a deliberate signal, so it wins over ordinary wording
    for (const [status, patterns] of Object.entries(STOCK_WORDS)) {
        if (patterns[0].test(text)) return status;
    }
    // Otherwise the phrase that comes last in the post wins ("sold out last week, back in stock today")
    let best = null;
    for (const [status, patterns] of Object.entries(STOCK_WORDS)) {
        for (const pattern of patterns.slice(1)) {
            const flags = pattern.flags.includes('g') ? pattern.flags : pattern.flags + 'g';
            for (const match of text.matchAll(new RegExp(pattern.source, flags))) {
                const end = match.index + match[0].length;
                // "not in stock" and "out of stock" also contain "in stock"/"stock": the sold-out reading wins a tie
                if (!best || end > best.end || (end === best.end && status === 'sold-out')) best = { status, end };
            }
        }
    }
    return best ? best.status : null;
}

const log = (...args) => console.log('[feed]', ...args);
const setOutput = async (name, value) => {
    if (process.env.GITHUB_OUTPUT) await writeFile(process.env.GITHUB_OUTPUT, `${name}=${value}\n`, { flag: 'a' });
};
const hide = (text) => (TOKEN ? String(text).split(TOKEN).join('***') : String(text));

async function graph(pathAndQuery) {
    const join = pathAndQuery.includes('?') ? '&' : '?';
    const response = await fetch(`${GRAPH}/${VERSION}/${pathAndQuery}${join}access_token=${encodeURIComponent(TOKEN)}`);
    const body = await response.json().catch(() => null);
    if (!response.ok || !body || body.error) {
        const err = (body && body.error) || {};
        const problem = new Error(hide(err.message || `Facebook answered with status ${response.status}`));
        problem.code = err.code;
        throw problem;
    }
    return body;
}

let ffmpegChecked = null;
async function hasFfmpeg() {
    if (ffmpegChecked === null) {
        ffmpegChecked = await run('ffmpeg', ['-version']).then(() => true, () => false);
        if (!ffmpegChecked) log('ffmpeg not found: photos are kept at Facebook size.');
    }
    return ffmpegChecked;
}

async function download(url, file, maxBytes) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`download failed with status ${response.status}`);
    const declared = Number(response.headers.get('content-length') || 0);
    if (maxBytes && declared > maxBytes) throw new Error('file is larger than the limit');
    const data = Buffer.from(await response.arrayBuffer());
    if (maxBytes && data.length > maxBytes) throw new Error('file is larger than the limit');
    await writeFile(file, data);
    return data.length;
}

const safeName = (id) => String(id).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

/** Saves a photo (or video cover) as feed/media/<name>.jpg and returns its site path and size. */
async function savePicture(url, name, hint = {}) {
    const file = path.join(MEDIA_DIR, `${name}.jpg`);
    const sitePath = `feed/media/${name}.jpg`;
    if (!existsSync(file)) {
        const raw = path.join(MEDIA_DIR, `${name}.download`);
        await download(url, raw, 25 * 1024 * 1024);
        if (await hasFfmpeg()) {
            // Shrinks very large photos and strips hidden camera data (location, device)
            await run('ffmpeg', ['-v', 'error', '-y', '-i', raw, '-vf', "scale='min(1280,iw)':-2", '-q:v', '4', '-map_metadata', '-1', '-f', 'mjpeg', file])
                .catch(async () => { await rename(raw, file); });
            if (existsSync(raw)) await unlink(raw);
        } else {
            await rename(raw, file);
        }
    }
    let width = Number(hint.width) || 0, height = Number(hint.height) || 0;
    if (await hasFfmpeg()) {
        const probe = await run('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]).catch(() => null);
        const match = probe && /(\d+),(\d+)/.exec(probe.stdout);
        if (match) { width = Number(match[1]); height = Number(match[2]); }
    }
    return { image: sitePath, width, height };
}

/** Tries to keep a short video on the site itself. Returns the site path, or null to use Facebook's player. */
async function saveVideo(sourceUrl, name, seconds) {
    const file = path.join(MEDIA_DIR, `${name}.mp4`);
    const sitePath = `feed/media/${name}.mp4`;
    if (!COPY_VIDEOS) return null;
    if (existsSync(file)) return sitePath;
    if (!sourceUrl) return null;
    if (seconds && seconds > MAX_HOSTED_MINUTES * 60) { log(`video ${name}: longer than ${MAX_HOSTED_MINUTES} min, using the Facebook player`); return null; }
    if (!(await hasFfmpeg())) return null;
    const raw = path.join(MEDIA_DIR, `${name}.download`);
    try {
        await download(sourceUrl, raw, MAX_DOWNLOAD_MB * 1024 * 1024);
        await run('ffmpeg', ['-v', 'error', '-y', '-i', raw,
            '-vf', "scale='min(720,iw)':-2", '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-b:a', '64k', '-movflags', '+faststart', '-map_metadata', '-1', file], { maxBuffer: 1 << 24 });
        const size = (await stat(file)).size;
        if (size > MAX_HOSTED_MB * 1024 * 1024) {
            log(`video ${name}: ${Math.round(size / 1048576)} MB after shrinking, using the Facebook player instead`);
            await unlink(file);
            return null;
        }
        return sitePath;
    } catch (error) {
        log(`video ${name}: could not copy it (${hide(error.message)}), using the Facebook player`);
        if (existsSync(file)) await unlink(file);
        return null;
    } finally {
        if (existsSync(raw)) await unlink(raw);
    }
}

/** Best available picture address for a photo attachment. */
async function bestPhotoUrl(attachment) {
    const fallback = attachment?.media?.image;
    const photoId = attachment?.target?.id;
    if (photoId) {
        const photo = await graph(`${photoId}?fields=images`).catch(() => null);
        const sizes = (photo?.images || []).filter((i) => i.source && i.width);
        if (sizes.length) {
            sizes.sort((a, b) => b.width - a.width);
            const pick = sizes.find((i) => i.width <= 1600) || sizes[sizes.length - 1];
            return { url: pick.source, width: pick.width, height: pick.height };
        }
    }
    return fallback?.src ? { url: fallback.src, width: fallback.width, height: fallback.height } : null;
}

async function buildPost(raw) {
    const name = safeName(raw.id);
    const post = {
        id: String(raw.id),
        date: raw.created_time || null,
        text: typeof raw.message === 'string' ? raw.message.trim() : '',
        url: typeof raw.permalink_url === 'string' && raw.permalink_url.startsWith('https://www.facebook.com/') ? raw.permalink_url : null,
    };

    const attachment = raw.attachments?.data?.[0];
    const kind = attachment?.media_type || attachment?.type || '';

    if (attachment && /video/.test(kind)) {
        const videoId = attachment.target?.id;
        const info = videoId ? await graph(`${videoId}?fields=source,length,permalink_url,picture`).catch(() => null) : null;
        const cover = attachment.media?.image?.src || raw.full_picture || info?.picture;
        if (cover) Object.assign(post, await savePicture(cover, name, attachment.media?.image));
        post.duration = Math.round(Number(info?.length) || 0) || undefined;
        const hosted = await saveVideo(info?.source || attachment.media?.source, name, post.duration);
        if (hosted) {
            post.video = hosted;
        } else {
            const link = info?.permalink_url ? `https://www.facebook.com${info.permalink_url.startsWith('/') ? '' : '/'}${info.permalink_url}` : post.url;
            if (link) post.embed = `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(link)}&show_text=false`;
        }
        if (!post.video && !post.embed) return post.text ? { id: post.id, date: post.date, text: post.text, url: post.url } : null;
    } else if (attachment && (kind === 'photo' || kind === 'album' || attachment.subattachments)) {
        const items = attachment.subattachments?.data || [];
        const first = kind === 'photo' ? attachment : (items.find((i) => i.media?.image?.src) || attachment);
        const picture = await bestPhotoUrl(first);
        if (picture) Object.assign(post, await savePicture(picture.url, name, picture));
        if (items.length > 1) post.photos = items.length;
    } else if (raw.full_picture && !/link|share/.test(kind)) {
        // Other kinds of post that still come with a picture of their own
        Object.assign(post, await savePicture(raw.full_picture, name));
    }
    // (A shared link's preview picture belongs to the linked site and is often blank, so it is not copied.)

    // A "picture" only a few pixels across is a blank placeholder, not a photo
    if (post.image && !post.video && !post.embed && (post.width < 200 || post.height < 200)) {
        await unlink(path.join(ROOT, post.image)).catch(() => {});
        delete post.image; delete post.width; delete post.height;
    }
    // A post that is nothing but a web address (for example a link to this website) has nothing to show here
    if (!post.image && /^https?:\/\/\S+$/i.test(post.text)) return null;

    if (!post.image && !post.text) return null;
    return post;
}

async function main() {
    if (!PAGE_ID || !TOKEN) {
        log('FB_PAGE_ID or FB_PAGE_TOKEN is not set yet, so there is nothing to fetch. The site keeps its permanent gallery cards.');
        await setOutput('changed', 'false');
        return;
    }
    await mkdir(MEDIA_DIR, { recursive: true });

    const fields = [
        'id', 'message', 'created_time', 'permalink_url', 'full_picture', 'is_published',
        'attachments{media_type,type,url,target{id},media{image{src,width,height},source},subattachments.limit(12){media_type,type,target{id},media{image{src,width,height}}}}',
    ].join(',');
    const page = await graph(`${encodeURIComponent(PAGE_ID)}/posts?fields=${encodeURIComponent(fields)}&limit=${Math.min(MAX_POSTS * 2, 50)}`);

    const posts = [];
    for (const raw of page.data || []) {
        if (posts.length >= MAX_POSTS) break;
        if (raw.is_published === false) continue;
        try {
            const post = await buildPost(raw);
            if (post) posts.push(post);
        } catch (error) {
            log(`skipped post ${raw.id}: ${hide(error.message)}`);
        }
    }
    log(`${posts.length} post(s) ready`);

    // Remove copies of media that are no longer shown
    const wanted = new Set(posts.flatMap((p) => [p.image, p.video]).filter(Boolean).map((p) => path.basename(p)));
    for (const file of await readdir(MEDIA_DIR)) {
        if (!wanted.has(file) && file !== '.gitkeep') await unlink(path.join(MEDIA_DIR, file));
    }

    const previous = existsSync(FEED_FILE) ? JSON.parse(await readFile(FEED_FILE, 'utf8').catch(() => '{}') || '{}') : {};
    const changed = JSON.stringify(previous.posts || []) !== JSON.stringify(posts);
    if (changed) {
        await writeFile(FEED_FILE, JSON.stringify({ updated: new Date().toISOString(), posts }, null, 2) + '\n');
        log('feed.json updated');
    } else {
        log('no new posts');
    }

    // Stock status: the newest post that mentions stock decides; with none in view, the last known status stays
    let stock = null;
    for (const raw of page.data || []) {
        if (raw.is_published === false) continue;
        const status = stockFromText(raw.message);
        if (status) {
            const link = typeof raw.permalink_url === 'string' && raw.permalink_url.startsWith('https://www.facebook.com/') ? raw.permalink_url : null;
            stock = { stock: status, date: raw.created_time || null, post: link };
            break;
        }
    }
    const oldStatus = existsSync(STOCK_FILE) ? await readFile(STOCK_FILE, 'utf8').catch(() => '') : '';
    const known = /"stock":\s*"(in-stock|low|sold-out)"/.exec(oldStatus);
    if (!stock && known) {
        log(`no recent post mentions stock: keeping "${known[1]}"`);
    } else {
        const body = `/* Written automatically from your Facebook posts. To set stock by hand, change "stock" in js/config.js. */\nwindow.FEED_STATUS = ${JSON.stringify(stock || { stock: null })};\n`;
        if (body !== oldStatus) await writeFile(STOCK_FILE, body);
        log(stock ? `stock status: "${stock.stock}" (from the post of ${String(stock.date).slice(0, 10)})` : 'no post mentions stock yet: the site uses its fallback');
    }

    // A small weekly marker keeps this scheduled job from being paused by GitHub for inactivity
    const now = new Date();
    const week = `${now.getUTCFullYear()}-week-${Math.ceil(((now - Date.UTC(now.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7)}`;
    await writeFile(path.join(FEED_DIR, 'last-check.txt'), `Feed last checked in ${week}\n`);
    await setOutput('changed', changed ? 'true' : 'false');
}

const runDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (runDirectly) main().catch(async (error) => {
    console.error('[feed] Could not update the Facebook feed.');
    console.error('[feed] ' + hide(error.message));
    if (error.code === 190) {
        console.error('[feed] The Facebook token has expired or been cancelled (this happens after a password change).');
        console.error('[feed] Make a new one by repeating steps 3 and 4 of FACEBOOK-FEED-SETUP, then update the FB_PAGE_TOKEN secret.');
    } else if (error.code === 10 || error.code === 200) {
        console.error('[feed] The token is missing a permission. It needs pages_show_list, pages_read_engagement and pages_read_user_content.');
    }
    console.error('[feed] The website keeps showing the posts it already has.');
    await setOutput('changed', 'false');
    process.exit(1);
});
