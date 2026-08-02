# Listahan

Bookkeeping for sari-sari store owners. Record sales in seconds, track paninda and stock, keep utang straight, and see gross profit for the month. Works offline, needs no signup, and keeps every entry on the phone.

Built by Mary Jeiel Arnaiz, Lala, Lanao del Norte.

## Who it is for

A store owner on a cheap Android phone, often without signal, standing behind the counter with a customer waiting. Five tabs:

- **Tinda**: tap products, then Cash or Utang. A sale takes a few seconds. Undo is available for 10 seconds.
- **Paninda**: products, stock, puhunan, price, restocks, low stock markers. Hiding a product keeps its history.
- **Utang**: who owes what, oldest unpaid date, and Bayad for full or partial payments.
- **Kita**: pick a month and see gross profit, sales, puhunan, cash in vs utang, top sellers, fastest turnover, inventory left and its value, and low stock.
- **Settings**: store name, low stock level, CSV downloads, JSON backup and restore, clear all data.

Every sale line saves the price and puhunan at the time of sale, so changing a price later never changes old profit numbers.

## Your data lives on this phone

All entries are stored in the phone's browser storage under one key (`listahan.v1`). Nothing is sent anywhere. That also means:

- If the phone is lost, broken, or reset, the entries are gone.
- If the browser's site data for the app is cleared, the entries are gone.

**Download a backup regularly.** Settings, then Download my entries, then **Everything (JSON)**. Keep the file somewhere safe (another phone, a memory card, an email to yourself). Restore it any time with **Restore from backup**.

## Run it locally

Any static file server works. With Python installed:

```
cd listahan
python3 -m http.server 8000
```

Then open http://localhost:8000 in Chrome.

You can also just open `index.html` directly in a browser. Everything works except installing to the home screen and offline mode, because service workers only run over http or https.

## Put it on GitHub Pages

1. Create an empty public repository named `listahan` at github.com (no README, no license, nothing).
2. From inside this folder, type:

```
git init
git add .
git commit -m "Listahan v1"
git branch -M main
git remote add origin https://github.com/YOURNAME/listahan.git
git push -u origin main
```

3. On github.com open the repository, then **Settings**, then **Pages**. Under **Build and deployment**, set Source to **Deploy from a branch**, pick branch **main** and folder **/ (root)**, and save.
4. Wait a minute, then open `https://YOURNAME.github.io/listahan/` on the phone in Chrome.
5. In Chrome, open the menu and tap **Add to Home screen**. The app now opens like any other app and works with no signal after that first load.

## Updating the app

Push changes to the repository, then open the app twice. The first open serves the saved copy and fetches the new one in the background; the second open runs the new version.

## Files

```
index.html      the app shell
style.css       all styles
app.js          all logic and screens
sw.js           service worker for offline
manifest.json   PWA manifest
icon.svg        app icon
```
