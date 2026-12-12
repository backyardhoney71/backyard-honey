/* =====================================================================
   BACKYARD HONEY - SETTINGS YOU CAN CHANGE
   Edit the values, save, and upload this file. Keep the "quotes" and commas.
   ===================================================================== */
window.SITE_CONFIG = {

    // Which look the site uses. Pick a number:
    //   1 = Jar Label     2 = Market Stall   3 = Field Notes
    //   4 = Honeycomb     5 = Hedgerow       6 = Golden Hour
    // Tip: add ?design=3 to the end of your site address to try a look without changing this.
    design: 2,

    // Stock: this drives the badge on the honey card AND the bar at the top of the page.
    //   "auto"      follows your Facebook posts. The newest post that mentions stock decides.
    //               Most reliable: put #instock, #lastfew or #soldout in the post.
    //               Plain wording works too: "back in stock", "last few", "sold out" ...
    //   or set it yourself: "in-stock", "low" or "sold-out"
    stock: "auto",

    // What "auto" shows until a Facebook post mentions stock
    stockIfUnknown: "sold-out",

    // The coloured bar across the very top of the page: one message per stock level
    announcement: {
        show: true,                       // true = show the bar, false = hide it
        "in-stock": {
            text: "🍯 IN STOCK NOW • £10 a jar • Message us on Facebook to order",
            backgroundColor: "#15803d",   // green
            textColor: "#ffffff"
        },
        "low": {
            text: "⏳ LAST FEW JARS • Message us on Facebook to order",
            backgroundColor: "#f59e0b",   // amber
            textColor: "#1C1917"
        },
        "sold-out": {
            text: "⚠️ CURRENTLY SOLD OUT • Next Fresh Honey Harvest Coming Soon!",
            backgroundColor: "#dc2626",   // red
            textColor: "#ffffff"
        }
    },

    // Where the "Message us to order" buttons go (opens Messenger with your Page)
    messageLink: "https://m.me/61592085643779",

    // Facebook posts in the gallery (filled in automatically once the feed is set up)
    facebookFeed: {
        show: true,       // false = only show the permanent gallery cards
        firstShown: 8     // how many gallery cards show before the "Show more" button
    }

};

/* ---------------------------------------------------------------------
   Nothing below needs editing. It applies the design, the saved
   light/dark choice and the bar colours before the page is drawn.
   --------------------------------------------------------------------- */
(function () {
    var root = document.documentElement;
    var cfg = window.SITE_CONFIG || {};

    var design = parseInt(cfg.design, 10);
    var preview = /[?&]design=([1-6])\b/.exec(location.search);
    if (preview) design = parseInt(preview[1], 10);
    if (!(design >= 1 && design <= 6)) design = 1;
    root.setAttribute('data-design', String(design));

    try {
        if (localStorage.getItem('color-theme') === 'dark') root.classList.add('dark');
    } catch (e) { /* storage blocked: stay in light mode */ }

    // Work out the stock level: from Facebook when set to "auto", otherwise the fixed setting
    var LEVELS = { 'in-stock': 1, 'low': 1, 'sold-out': 1 };
    var stock = cfg.stock;
    if (stock === 'auto') stock = (window.FEED_STATUS && window.FEED_STATUS.stock) || cfg.stockIfUnknown;
    if (!LEVELS[stock]) stock = 'sold-out';
    window.SITE_STOCK = stock;

    var bar = cfg.announcement || {};
    var message = bar[stock] || {};
    if (bar.show === false) root.classList.add('no-announcement');
    if (message.backgroundColor) root.style.setProperty('--announcement-bg', message.backgroundColor);
    if (message.textColor) root.style.setProperty('--announcement-fg', message.textColor);
})();
