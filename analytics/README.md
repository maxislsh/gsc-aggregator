# Pulsedeck

A dashboard for **Google Analytics 4** across many properties, running entirely in your browser.
It is the sister app of SERPdeck (the Search Console dashboard one folder up) and is built the same way:
static files, no server, no build step, data cached in IndexedDB.

- **All properties at once**: sessions, users, key events, key event rate, revenue and engagement rate, with change against the previous period or last year.
- **Dashboard**: totals and a daily chart for every property together, biggest gains and drops, key events by property, and users on each site right now (Realtime API).
- **Properties**: cards or a sortable table with sparklines, search, pins, CSV and Excel export.
- **Each property**: KPIs, daily chart and tabs for channels, source / medium, landing pages, pages, countries, devices and events (key events are starred). Every table can be searched and exported.
- **Filters** for channel (for example Organic Search only, to see which landing pages bring leads and sales from Google) and device.
- **Languages**: English, Ukrainian and Russian (`js/i18n.js`). Light, dark or system theme. Opens with demo data.

## Setup

1. In Google Cloud, use a project of its own (ours is `pulsedeck-518413`, client "Pulsedeck web", in production, unverified) (not SERPdeck's), so Analytics access never affects SERPdeck's sign-in.
2. Enable the **Google Analytics Admin API** and the **Google Analytics Data API**.
3. In Google Auth Platform, set up the consent screen (External), add the scope `https://www.googleapis.com/auth/analytics.readonly`, home page and privacy policy (`privacy.html`).
   This scope is *sensitive*: until Google verifies the app, users see an "unverified app" screen first (Advanced → Go to Pulsedeck), and at most 100 users can sign in.
4. Add the people who will use it as test users.
5. Create an OAuth client of type **Web application** with the site's origin (for GitHub Pages, `https://<user>.github.io`) and `http://localhost:8080` as authorized JavaScript origins.
6. Put its client ID in `js/config.js`.

Run locally with `python3 -m http.server 8080` in this folder. Before each commit, run `./bump-version.sh` here so browsers pick up the new files.
