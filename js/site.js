/* Backyard Honey - page behaviour. Settings live in js/config.js. */
(function () {
    'use strict';

    var root = document.documentElement;
    var cfg = window.SITE_CONFIG || {};
    var byId = function (id) { return document.getElementById(id); };
    var all = function (sel, scope) { return Array.prototype.slice.call((scope || document).querySelectorAll(sel)); };
    var el = function (tag, className, text) {
        var node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null) node.textContent = text;
        return node;
    };

    /* ---------- 1. Seasonal note in the header ---------- */
    var seasonalText = byId('seasonal-text');
    if (seasonalText) {
        var month = new Date().getMonth();
        seasonalText.textContent =
            month >= 2 && month <= 4 ? 'Spring Blossom Harvest' :
            month >= 5 && month <= 7 ? 'Summer Wildflower Harvest' :
            month >= 8 && month <= 10 ? 'Autumn Golden Harvest' :
            'Winter Hive Rest & Stock';
    }

    /* ---------- 2. Announcement bar text ---------- */
    var stockLevel = window.SITE_STOCK || 'sold-out';
    var announcement = (cfg.announcement && cfg.announcement[stockLevel]) || {};
    var annText = byId('announcement-text');
    if (annText) annText.textContent = announcement.text || 'Raw local honey from our own hives in Huntingdon';

    /* ---------- 3. Light / dark mode ---------- */
    var themeToggle = byId('theme-toggle');
    function readTheme() { try { return localStorage.getItem('color-theme'); } catch (e) { return null; } }
    function saveTheme(value) { try { localStorage.setItem('color-theme', value); } catch (e) { /* storage blocked */ } }
    root.classList.toggle('dark', readTheme() === 'dark');
    if (themeToggle) {
        themeToggle.addEventListener('click', function () {
            var dark = !root.classList.contains('dark');
            root.classList.toggle('dark', dark);
            saveTheme(dark ? 'dark' : 'light');
        });
    }

    /* ---------- 4. Stock badge and message links ---------- */
    var stockBadge = byId('stock-badge');
    var STOCK = { 'in-stock': 'In stock now', 'low': 'Last few jars', 'sold-out': 'Sold out for now, more soon' };
    if (stockBadge && STOCK[stockLevel]) {
        stockBadge.textContent = STOCK[stockLevel];
        stockBadge.setAttribute('data-stock', stockLevel);
        stockBadge.hidden = false;
    }
    if (typeof cfg.messageLink === 'string' && /^https:\/\/(m\.me|www\.facebook\.com|www\.messenger\.com)\//.test(cfg.messageLink)) {
        all('[data-message-link]').forEach(function (a) { a.href = cfg.messageLink; });
    }

    /* ---------- 5. "Ways to enjoy it" filter ---------- */
    var pairingTabs = all('.pairing-tab');
    var pairingCards = all('.pairing-card');
    pairingTabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
            pairingTabs.forEach(function (t) {
                t.classList.toggle('is-active', t === tab);
                t.setAttribute('aria-pressed', t === tab ? 'true' : 'false');
            });
            var category = tab.getAttribute('data-category');
            pairingCards.forEach(function (card) {
                card.classList.toggle('is-hidden', category !== 'all' && card.getAttribute('data-category') !== category);
            });
        });
    });

    /* ---------- 6. Mobile menu ---------- */
    var menuBtn = byId('mobile-menu-btn');
    var menu = byId('mobile-menu');
    function setMenu(open) {
        if (!menu || !menuBtn) return;
        menu.hidden = !open;
        menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    }
    if (menuBtn && menu) {
        menuBtn.addEventListener('click', function () { setMenu(menu.hidden); });
        all('a', menu).forEach(function (link) { link.addEventListener('click', function () { setMenu(false); }); });
    }

    /* ---------- 7. Questions and answers ---------- */
    all('.faq-btn').forEach(function (button) {
        button.addEventListener('click', function () {
            var answer = byId(button.getAttribute('aria-controls'));
            if (!answer) return;
            answer.hidden = !answer.hidden;
            button.setAttribute('aria-expanded', answer.hidden ? 'false' : 'true');
        });
    });

    /* ---------- 8. Broken image fallback (swaps once, never loops) ---------- */
    var modalError = byId('modal-error');
    function useFallback(img) {
        var fallback = img.getAttribute('data-fallback');
        if (!fallback || img.getAttribute('data-fallback-used')) return;
        img.setAttribute('data-fallback-used', '1');
        img.src = fallback;
        if (img.id === 'modal-img' && modalError) modalError.hidden = false;
    }
    document.addEventListener('error', function (event) {
        var target = event.target;
        if (target && target.tagName === 'IMG') useFallback(target);
    }, true);
    all('img[data-fallback]').forEach(function (img) {
        if (img.getAttribute('src') && img.complete && img.naturalWidth === 0) useFallback(img);
    });

    /* ---------- 9. Photo and video pop-ups ---------- */
    var imageModal = byId('image-modal');
    var modalImg = byId('modal-img');
    var modalCaption = byId('modal-caption');
    var videoModal = byId('video-modal');
    var videoBox = byId('video-box');
    var video = byId('modal-video');
    var embed = byId('modal-embed');
    var partsNav = byId('video-parts');
    var videoCaption = byId('modal-video-caption');
    var videoLink = byId('modal-video-link');
    var lastOpener = null;
    var playlist = [];
    var playing = 0;

    function showModal(modal, opener) {
        lastOpener = opener || null;
        modal.hidden = false;
        document.body.style.overflow = 'hidden';
        var close = modal.querySelector('[data-modal-close]');
        if (close) close.focus();
    }

    function openLightbox(src, caption, opener) {
        if (!imageModal || !modalImg) return;
        modalImg.removeAttribute('data-fallback-used');
        if (modalError) modalError.hidden = true;
        modalImg.alt = caption || '';
        modalImg.src = src;
        if (modalCaption) modalCaption.textContent = caption || '';
        showModal(imageModal, opener);
    }

    function playPart(index) {
        if (!video || !playlist[index]) return;
        playing = index;
        video.src = playlist[index];
        all('button', partsNav).forEach(function (b, i) {
            if (i === index) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
        });
        var started = video.play();
        if (started && started.catch) started.catch(function () { /* the visitor can press play */ });
    }

    // options: { src, parts, poster, shape, caption, embed, link }
    function openVideo(options, opener) {
        if (!videoModal || !video || !embed) return;
        if (videoBox) videoBox.classList.toggle('is-portrait', options.shape === 'portrait');
        if (videoCaption) videoCaption.textContent = options.caption || '';
        if (videoLink) {
            var onFacebook = typeof options.link === 'string' && options.link.indexOf('https://www.facebook.com/') === 0;
            videoLink.hidden = !(options.embed && onFacebook);
            if (onFacebook) videoLink.href = options.link;
        }
        while (partsNav.firstChild) partsNav.removeChild(partsNav.firstChild);
        partsNav.hidden = true;

        if (options.embed) {
            // Only Facebook's own video player may be shown here
            if (options.embed.indexOf('https://www.facebook.com/plugins/video.php?') !== 0) return;
            video.hidden = true;
            embed.hidden = false;
            embed.src = options.embed;
        } else {
            embed.hidden = true;
            video.hidden = false;
            video.poster = options.poster || '';
            var count = parseInt(options.parts, 10);
            playlist = [];
            if (count > 1) {
                for (var i = 1; i <= count; i++) playlist.push(options.src + i + '.mp4');
                playlist.forEach(function (unused, index) {
                    var b = el('button', null, 'Part ' + (index + 1));
                    b.type = 'button';
                    b.addEventListener('click', function () { playPart(index); });
                    partsNav.appendChild(b);
                });
                partsNav.hidden = false;
            } else {
                playlist.push(options.src);
            }
            playPart(0);
        }
        showModal(videoModal, opener);
    }
    if (video) {
        video.addEventListener('ended', function () {
            if (playing < playlist.length - 1) playPart(playing + 1);
        });
    }

    function closeModals() {
        var wasOpen = false;
        [imageModal, videoModal].forEach(function (modal) {
            if (modal && !modal.hidden) { modal.hidden = true; wasOpen = true; }
        });
        if (!wasOpen) return;
        if (video) { video.pause(); video.removeAttribute('src'); video.load(); }
        if (embed) embed.src = 'about:blank';
        if (modalImg) modalImg.removeAttribute('src');
        playlist = [];
        document.body.style.overflow = '';
        if (lastOpener && lastOpener.focus) lastOpener.focus();
        lastOpener = null;
    }

    document.addEventListener('click', function (event) {
        var target = event.target;
        if (!target.closest) return;
        var trigger = target.closest('[data-lightbox], [data-video], [data-embed]');
        if (trigger) {
            if (trigger.hasAttribute('data-lightbox')) {
                openLightbox(trigger.getAttribute('data-lightbox'), trigger.getAttribute('data-caption'), trigger);
            } else {
                openVideo({
                    src: trigger.getAttribute('data-video'),
                    parts: trigger.getAttribute('data-video-parts'),
                    poster: trigger.getAttribute('data-poster'),
                    shape: trigger.getAttribute('data-shape'),
                    caption: trigger.getAttribute('data-caption'),
                    embed: trigger.getAttribute('data-embed'),
                    link: trigger.getAttribute('data-link')
                }, trigger);
            }
            return;
        }
        if (target.closest('[data-modal-close]') || target.hasAttribute('data-modal')) closeModals();
    });

    document.addEventListener('keydown', function (event) {
        if (event.key !== 'Escape') return;
        closeModals();
        if (menu && !menu.hidden) setMenu(false);
    });

    /* ---------- 10. Gallery: Facebook posts and "Show more" ---------- */
    var postsGrid = byId('posts');
    var moreBtn = byId('posts-more');
    var feedCfg = cfg.facebookFeed || {};
    var firstShown = parseInt(feedCfg.firstShown, 10) > 0 ? parseInt(feedCfg.firstShown, 10) : 8;
    var SAFE_MEDIA = /^feed\/media\/[A-Za-z0-9._-]+$/;

    function collapsePosts() {
        if (!postsGrid) return;
        var cards = all('.post', postsGrid);
        cards.forEach(function (card, index) { card.classList.toggle('is-collapsed', index >= firstShown); });
        if (moreBtn) moreBtn.hidden = cards.length <= firstShown;
    }
    if (moreBtn) {
        moreBtn.addEventListener('click', function () {
            var hiddenCards = all('.post.is-collapsed', postsGrid);
            hiddenCards.slice(0, firstShown).forEach(function (card) { card.classList.remove('is-collapsed'); });
            if (hiddenCards.length <= firstShown) moreBtn.hidden = true;
            if (hiddenCards[0]) { var first = hiddenCards[0].querySelector('button, a'); if (first) first.focus(); }
        });
    }

    function durationLabel(seconds) {
        seconds = Math.round(Number(seconds) || 0);
        if (!seconds) return 'Video';
        if (seconds < 60) return 'Video, ' + seconds + ' sec';
        var mins = Math.floor(seconds / 60), rest = seconds % 60;
        return 'Video, ' + mins + ' min' + (rest >= 5 && mins < 10 ? ' ' + rest : '');
    }

    function buildPost(post) {
        var text = typeof post.text === 'string' ? post.text.trim() : '';
        var firstLine = text.split('\n')[0];
        var caption = firstLine ? (firstLine.length > 90 ? firstLine.slice(0, 88) + '…' : firstLine) : 'From our Facebook page';
        var image = SAFE_MEDIA.test(post.image || '') ? post.image : null;
        var ownVideo = SAFE_MEDIA.test(post.video || '') ? post.video : null;
        var fbPlayer = typeof post.embed === 'string' && post.embed.indexOf('https://www.facebook.com/plugins/video.php?') === 0 ? post.embed : null;
        var isVideo = !!(ownVideo || fbPlayer);
        if (!image && !text) return null;

        var card = el('article', 'post post--feed' + (image ? '' : ' post--note'));
        if (image) {
            var media = el('button', 'post__media');
            media.type = 'button';
            media.setAttribute('data-caption', caption);
            if (ownVideo) {
                media.setAttribute('data-video', ownVideo);
                media.setAttribute('data-poster', image);
            } else if (fbPlayer) {
                media.setAttribute('data-embed', fbPlayer);
                if (typeof post.url === 'string') media.setAttribute('data-link', post.url);
            } else {
                media.setAttribute('data-lightbox', image);
            }
            if (isVideo && Number(post.height) > Number(post.width)) media.setAttribute('data-shape', 'portrait');
            media.setAttribute('aria-label', (isVideo ? 'Play video: ' : 'View photo full size: ') + caption);
            var img = el('img');
            img.src = image;
            img.alt = isVideo ? '' : caption;
            img.loading = 'lazy';
            img.decoding = 'async';
            if (Number(post.width) > 0 && Number(post.height) > 0) { img.width = Number(post.width); img.height = Number(post.height); }
            img.setAttribute('data-fallback', 'media/fallbackerror.jpg');
            media.appendChild(img);
            if (isVideo) {
                var play = el('span', 'post__play');
                var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
                svg.setAttribute('class', 'icon');
                var use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
                use.setAttribute('href', '#i-play');
                svg.appendChild(use);
                play.appendChild(svg);
                media.appendChild(play);
            }
            var extra = Number(post.photos) > 1 ? ', 1 of ' + Number(post.photos) : '';
            media.appendChild(el('span', 'post__kind', isVideo ? durationLabel(post.duration) : 'Photo' + extra));
            card.appendChild(media);
        }

        var body = el('div', 'post__body');
        if (text) body.appendChild(el('p', 'post__text', text.length > 240 ? text.slice(0, 237).trimEnd() + '…' : text));
        var meta = el('p', 'post__meta');
        var when = new Date(post.date);
        if (!isNaN(when)) {
            var time = el('time', null, when.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }));
            time.dateTime = when.toISOString();
            meta.appendChild(time);
        }
        if (typeof post.url === 'string' && post.url.indexOf('https://www.facebook.com/') === 0) {
            var link = el('a', null, 'See this post on Facebook');
            link.href = post.url;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            meta.appendChild(link);
        }
        if (meta.firstChild) body.appendChild(meta);
        card.appendChild(body);
        return card;
    }

    function loadFeed() {
        if (!postsGrid || feedCfg.show === false || !window.fetch || location.protocol === 'file:') return Promise.resolve();
        return fetch('feed/feed.json', { cache: 'no-cache' })
            .then(function (response) { return response.ok ? response.json() : null; })
            .then(function (feed) {
                if (!feed || !Array.isArray(feed.posts)) return;
                var fragment = document.createDocumentFragment();
                feed.posts.slice(0, 60).forEach(function (post) {
                    var card = post && buildPost(post);
                    if (card) fragment.appendChild(card);
                });
                postsGrid.insertBefore(fragment, postsGrid.firstChild);
            })
            .catch(function () { /* no feed yet: the permanent cards stay as they are */ });
    }
    collapsePosts();
    loadFeed().then(collapsePosts);

    /* ---------- 11. Message button that follows you on phones ---------- */
    var sticky = byId('sticky-cta');
    var hero = document.querySelector('.hero');
    var footer = document.querySelector('.site-footer');
    if (sticky && hero && footer && 'IntersectionObserver' in window) {
        var heroSeen = true, footerSeen = false;
        var update = function () { sticky.classList.toggle('is-visible', !heroSeen && !footerSeen); };
        new IntersectionObserver(function (entries) { heroSeen = entries[0].isIntersecting; update(); }).observe(hero);
        new IntersectionObserver(function (entries) { footerSeen = entries[0].isIntersecting; update(); }).observe(footer);
    }

    /* ---------- 12. Footer year ---------- */
    var year = byId('copyright-year');
    if (year) year.textContent = String(new Date().getFullYear());
})();
