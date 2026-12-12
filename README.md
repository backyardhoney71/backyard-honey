# Backyard Honey website

## To do
- Setup account manager to be able to add remove videos without the requirement of doing it from the source code
  (the automatic Facebook feed now covers this: see FACEBOOK-FEED-SETUP.md)

## Settings you can change: `js/config.js`
| Setting | What it does |
|---|---|
| `design` | Which of the six looks the site uses (1 to 6). Add `?design=3` to the site address to preview one first. |
| `stock` | `"auto"` follows your Facebook posts (use #instock, #lastfew or #soldout in a post, or plain wording like "back in stock"). Or fix it: `"in-stock"`, `"low"`, `"sold-out"`. Drives the honey card badge and the top bar. |
| `stockIfUnknown` | What "auto" shows until a post mentions stock |
| `announcement` | The bar at the top: on/off, and the text and colours for each stock level |
| `messageLink` | Where the "Message us to order" buttons go |
| `facebookFeed` | Show Facebook posts in the gallery, and how many cards show before "Show more" |

## Where things live
| What | File |
|---|---|
| Page content | `index.html` |
| Layout shared by every design | `css/base.css` |
| The six designs (colours, fonts, decoration) | `css/designs.css` |
| Page behaviour | `js/site.js` |
| Logo, hero and section photos | `img/` |
| Permanent gallery photos | `media/` |
| Facebook posts (filled in automatically) | `feed/` |
| The job that fetches Facebook posts | `.github/workflows/facebook-feed.yml` and `tools/fetch-facebook-feed.mjs` |

## Gallery
Photos and videos posted on the Facebook Page appear automatically once the feed is set up.
Videos play in a pop-up through Facebook's player, so there are no video files to add or manage.
The four photo cards in `index.html` are permanent. To add another, copy an `<article class="post">` block and
change `data-lightbox`, `data-caption`, `aria-label`, the `<img src>` and its `alt`.
