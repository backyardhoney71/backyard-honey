# Setting up the automatic Facebook feed

Once this is done, new posts on the Backyard Honey Facebook Page appear at the top of the website
gallery by themselves, usually within about an hour. You only do this once. Allow 30 to 40 minutes.

How it works: about once an hour GitHub runs a small job that asks Facebook for your Page's latest
posts, saves a copy of each photo and video cover into the `feed/` folder, and republishes
the site. The Facebook token it uses is stored in GitHub's locked "Secrets" box. It is never in the website.

You need: the Facebook account that manages the Backyard Honey Page, and your GitHub account.

---

## Part 1. Put the new website files on GitHub

1. Unzip `backyard-honey-website.zip` on your computer.
2. In your repository on github.com choose **Add file > Upload files**, drag in everything from the
   folder, and press **Commit changes**. The old video files in `media/` are no longer used and can be deleted.
3. Check the folder `.github/workflows/` made it across (folders starting with a dot are hidden on some
   computers and get skipped). In the repository you should see `.github/workflows/facebook-feed.yml`.
   If it is missing: **Add file > Create new file**, type `.github/workflows/facebook-feed.yml` as the
   name, paste in the contents of that file from the unzipped folder, and commit.
4. Open the **Actions** tab. If GitHub shows a button asking you to enable workflows, press it.

## Part 2. Create a Facebook "app" (this is just a key holder, nobody else ever sees it)

5. Go to https://developers.facebook.com and log in with the Facebook account that manages the Page.
   Press **Get Started** and accept the developer terms if you have not used it before.
6. Press **My Apps > Create App**. Name it `Backyard Honey Website Feed`.
   - If it asks for a use case, pick the one about managing your Page ("Manage everything on your Page").
     If that is not offered, pick **Other** and then **Business**.
   - You do not need to connect a business portfolio.
7. Leave the app in **Development** mode. Do not submit anything for review. Development mode is all
   you need, because the only person using the app is you, for your own Page.

## Part 3. Get the Page token

8. Open https://developers.facebook.com/tools/explorer (the Graph API Explorer).
9. On the right, under **Meta App**, choose `Backyard Honey Website Feed`.
10. Under **User or Page** choose **Get User Access Token**.
11. Under **Permissions** add these three:
    `pages_show_list`, `pages_read_engagement`, `pages_read_user_content`
12. Press **Generate Access Token**. Facebook asks you to log in and choose which Pages to allow:
    tick **Backyard Honey** and continue.
13. Make the token long-lasting: press the small **(i)** icon beside the token, choose
    **Open in Access Token Tool**, then press **Extend Access Token** at the bottom. Copy the new long
    token it shows.
14. Go back to the Graph API Explorer, paste that long token into the **Access Token** box, type
    `me/accounts` into the query box at the top and press **Submit**.
15. In the answer, find the block for **Backyard Honey**. Copy two things from it:
    - `"access_token"`: the long string. This is your **Page token**.
    - `"id"`: the Page number (it should be `61592085643779`).
16. Optional check: paste the Page token into https://developers.facebook.com/tools/debug/accesstoken
    and press **Debug**. It should say **Type: Page** and **Expires: Never**.

Treat the Page token like a password. Do not paste it into the website files, an email or a chat.

## Part 4. Give the token to GitHub

17. In your repository go to **Settings > Secrets and variables > Actions**.
18. Press **New repository secret** and add:
    - Name `FB_PAGE_ID`, value the Page number from step 15.
    - Name `FB_PAGE_TOKEN`, value the Page token from step 15.

## Part 5. Switch it on

19. Open the **Actions** tab, choose **Facebook feed** on the left, press **Run workflow**, then the
    green **Run workflow** button.
20. After a minute or two the run should show a green tick. Click into it and open
    **Fetch the latest Facebook posts**. You should see a line like `[feed] 12 post(s) ready`.
21. Wait a few minutes, then open your website and scroll to the gallery. Your newest Facebook posts
    are now at the top, in the site's own cards.

If the run is green but the posts are not on the site after ten minutes:
go to **Settings > Pages**, and under **Build and deployment > Source** change
**Deploy from a branch** to **GitHub Actions**. Then repeat step 19. From then on this same job
publishes the site every time you upload files or a new post arrives.

---

## What to expect day to day

- Nothing to do. Post on Facebook as normal.
- Photos appear on the site in your own gallery cards and open full size.
- Videos appear as a card with a play button and play in a pop-up through Facebook's own player.
  Nothing is uploaded to the website by hand.
- A post you delete or hide on Facebook disappears from the site at the next check.
- Stock follows your posts. The newest post that mentions stock sets the bar at the top of the site and the
  badge on the honey card. The reliable way is a hashtag in the post: `#instock`, `#lastfew` or `#soldout`.
  Plain wording is recognised too ("back in stock", "last few", "sold out"). To overrule it, set `stock` in
  `js/config.js` to `"in-stock"`, `"low"` or `"sold-out"` instead of `"auto"`.
- The cards at the bottom of the gallery (the ones in `index.html`) are permanent and stay put.
- To turn the feed off, set `facebookFeed: { show: false ... }` in `js/config.js`.

## If something stops working

| What you see | What to do |
|---|---|
| Red cross on a run, log says the token **has expired or been cancelled** | This happens after a Facebook password change. Repeat steps 8 to 15 and update the `FB_PAGE_TOKEN` secret (step 18). |
| Log says the token is **missing a permission** | Repeat steps 10 to 15 making sure all three permissions in step 11 are added. |
| Log says `FB_PAGE_ID or FB_PAGE_TOKEN is not set yet` | The secrets are missing or misnamed. Check step 18. |
| Red cross on **Save the feed into the repository** mentioning permission denied | **Settings > Actions > General > Workflow permissions**: choose **Read and write permissions**, save, run again. |
| GitHub emails that a scheduled workflow was disabled | Open **Actions > Facebook feed** and press **Enable workflow**. |
| Site shows old posts but nothing is broken | Facebook was briefly unreachable. The site keeps what it has and catches up at the next check. |

If a run fails and the table doesn't cover it, copy the red lines from the log (they never contain
the token) and send them over.
