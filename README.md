# SERPdeck

A fast, multi-site dashboard for **Google Search Console** that runs entirely in your browser.
No server, no database, no build step: just static files you can host on GitHub Pages.

- **Date range picker**: presets from the last day to 16 months, or any dates on a calendar. Compare with the previous period, the same period last year, a custom range, or nothing.
- **Filters**: search type (web, image, video, news, Discover, Google News), country, device, page URL and query, applied everywhere. Text fields and search boxes take plain text, `/regex/`, or `!` to exclude.
- **Google updates on charts**: confirmed core and spam updates are shaded on every chart (list in `js/updates.js`).
- **Indexing**: sitemap status, submitted URLs, errors, warnings and when Google last read them, for every site.
- **Speed**: Core Web Vitals (LCP, INP, CLS from real Chrome users) for every site and its top pages by clicks, phone or desktop, plus a Lighthouse test with the main fixes for any page. Needs a free Google API key, see below.
- **SERP**: Google results for any query, country, language and device; every ranking page taken apart (meta tags, headings, text size, images, links, Schema.org); a comparison with your page and a brief for the writer. Needs a Bright Data key and the helper extension, see below.
- **Languages**: English, Ukrainian and Russian (`js/i18n.js`). Light, dark or system theme.
- **Insights on each site**: queries almost in the top 3, queries with unusually low CTR, keyword cannibalization and pages losing clicks week after week.
- **Page groups**: group pages by your own URL rules (or by first folder automatically) and see clicks, share and change per section; one click shows a section on all charts.
- **AI Overviews and AI Mode**: clicks, impressions and share of impressions from Google's AI features for every site (Search Console API `scope: generativeAi`, data since 18 May 2026), plus an AI tab with pages on each site.
- **Snippet check**: top-10 pages with far fewer clicks than usual for their positions, with the queries they show for.
- **Unusual days**: days whose clicks or impressions differ sharply from the same weekday in the 4 weeks before are marked on charts and listed on the dashboard; click one to see which queries, pages and countries changed.
- **Content gaps**: topics the site shows for beyond the first page with no page that answers them, grouped from queries, with what to do: create a page, promote the right one or rework a weak one.
- **New and lost queries** between the two compared periods.
- **Tracked queries**: star any query to follow its position day by day on one page.
- **World map** of clicks, impressions or click change on the Countries tab.
- **Excel and CSV export** from every table and chart (a real .xlsx, built in the browser).
- **Brand vs non-brand** split per site, from your own brand words or a regex.
- **Notes** on charts for your own changes, next to Google updates.
- **Settings backup**: export and import tags, pins, notes, brands and rules as one JSON file.
- **Installable app (PWA)** with an offline app shell, and a phone layout.
- **Google updates list refreshes itself** daily via GitHub Actions (`.github/workflows/google-updates.yml`).
- **Client report**: one site and one month on A4 pages, saved as PDF from the browser. Search Console next to leads (GA4 key events, through Pulsedeck's sign-in), with conclusions written from the numbers that you can edit, in English, Ukrainian or Russian.
- **Dashboard**: totals across all properties, a daily chart against the previous period, biggest gains and drops, clicks by tag.
- **Sites**: every property as a card or in a sortable table, with clicks, impressions, CTR, position, period-over-period change and sparklines. Search, tags, pins, CSV export.
- **Site page**: toggle metrics on the chart, compare periods, and break down by query, page, country or device, with new and lost rows marked.
- **Movers**: winners and losers by clicks, impressions or position.
- **Alerts**: a drop rule (for example, clicks −30% over 7 days vs the 7 before); matching sites get a badge and a red outline.
- **Inspect URL**: up to 2,000 URLs at a time, or the top pages of a property; results grouped by coverage state, kept in the browser, exportable, with a daily quota counter.
- **Ctrl/⌘ K** jumps to any site or page.

It opens with demo data, so you can try everything before connecting Google.

## How it works

The browser signs in with Google Identity Services (OAuth, read-only scope `webmasters.readonly`) and calls the Search Console API directly.
Daily data is cached in IndexedDB, so reloads are instant. Only missing days are fetched, and the last few days are refreshed every 6 hours, because Google revises them.
Tags, pins and settings live in `localStorage`. Nothing leaves your browser except requests to Google.

## Deploy on GitHub Pages

1. Push this folder to a GitHub repository.
2. Go to **Settings → Pages**, pick **Deploy from a branch**, then select `main` and `/ (root)`.
3. Your site will be at `https://<user>.github.io/<repo>/`.

## Connect Search Console (one-time)

1. In Google Cloud, create a project and enable the **Google Search Console API**.
2. Configure the **OAuth consent screen**: choose External and add yourself and your teammates as test users.
3. Under **Credentials**, create an **OAuth client ID** of type **Web application**.
4. Add **Authorized JavaScript origins**: `https://<user>.github.io` and, for local work, `http://localhost:8080`.
5. Open SERPdeck, go to **Connect**, paste the client ID and sign in.

To spare teammates from pasting the client ID, put it in `js/config.js`. A client ID is not a secret.

## Speed page: API key (one-time)

1. In the same project enable the **Chrome UX Report API** and the **PageSpeed Insights API**.
2. Under **Credentials** create an **API key**. Restrict it to these two APIs and to the website `https://<user>.github.io/*`.
3. Paste it on the **Speed** page. To spare teammates from doing this, put it in `DEFAULT_PSI_KEY` in `js/config.js`: anyone can read it there, so keep the restrictions.

Chrome UX Report allows 150 requests a minute, so 30 sites with 10 pages each take about two and a half minutes. Results are kept for a day.

## SERP page: Bright Data key and Chrome extension (one-time)

1. Sign up at [brightdata.com](https://brightdata.com/cp/start), create a **SERP API** zone and copy its name and your API key to the **SERP** page. As of December 2026 Bright Data [advertises](https://brightdata.com/blog/web-data/best-free-serp-apis) 5,000 free requests a month without a card. Every 10 results cost one request, plus one per query for the blocks around them.
2. Download `serpdeck-extension.zip` from the SERP page, unpack it, open `chrome://extensions`, turn on Developer mode, press **Load unpacked** and choose the folder. Reload SERPdeck.

The extension (`extension/`) exists because a web page may not download other sites. It answers only the SERPdeck addresses listed in `extension/manifest.json`; add your own address there if you host a copy. After changing it, raise its version and run `extension/build.sh`. Pages are parsed in SERPdeck itself (`js/pageparse.js`), so parser changes need no new extension.

Limits: pages drawn by scripts have almost no text in their HTML and are left out of the comparison; some sites refuse downloads. The list of sites is taken from Google's Web tab (`udm=14`), because Google serves wrong ordinary results to such services; positions there can differ a little from the ordinary page. Links that Google hides behind `google.com/goto` are opened one by one with a pause, so ten pages take up to a minute.

## Run locally

ES modules need an HTTP server (opening `file://` won't work):

```bash
python3 -m http.server 8080
# open http://localhost:8080
```

## Project layout

```
index.html      shell: header, nav, overlays
styles.css      all styles; light and dark follow the system
js/app.js       state, views, routing, events
js/gsc.js       OAuth + Search Console API client
js/speed.js     Speed page: Core Web Vitals and Lighthouse
js/report.js    monthly client report (PDF through the print dialog)
js/serpview.js  SERP page: results, page tables, comparison, brief
js/serp.js      talks to the extension, reads Bright Data's answer
js/pageparse.js page facts from HTML, comparison with the top
js/serpdemo.js  made-up results and pages for demo mode
extension/      Chrome extension that downloads pages
js/psi.js       Chrome UX Report and PageSpeed Insights API client
js/demo.js      deterministic demo data with the same shape as the API
js/gaps.js      content gap detection (what pages are about, topics)
js/chart.js     SVG sparkline and interactive line chart
js/store.js     localStorage / IndexedDB with fallbacks
js/util.js      formatting and date helpers
js/config.js    optional default OAuth client ID
```

## Limits worth knowing

- Search Console keeps 16 months of data. Fresh days appear after about 2 days.
- URL Inspection: 2,000 requests a day and 600 a minute per property.
- Access tokens last one hour. After that, press **Reconnect**; cached data stays visible in the meantime.
- With hundreds of properties, the first sync takes a while (4 parallel requests). Later syncs only fetch new days.

World map outlines: Natural Earth via `world-atlas` (public domain).

## License

MIT

## Deploying changes

Run `./bump-version.sh` before each commit. GitHub Pages lets browsers cache files for 10 minutes; the script stamps a version on every import so users get the new code right away.
