# Deploy Listahan to GitHub (on phone)

**What you have:** `index.html` file.

**What you need:** A GitHub account (you have this).

## Step 1: Create or use existing repo

On github.com:
- If you don't have a `listahan` repo, click "New" and create a public repository named exactly `listahan` (no README, no License, nothing else)
- If you already have one, open it

## Step 2: Upload index.html

In your `listahan` repo:
1. Click "Add file" → "Upload files"
2. Drag or tap to select the `index.html` file
3. Scroll down, click "Commit changes"

## Step 3: Enable GitHub Pages

Still in the repo:
1. Click "Settings" (top right)
2. Scroll left sidebar, click "Pages"
3. Under "Build and deployment":
   - **Source**: Deploy from a branch
   - **Branch**: main
   - **Folder**: / (root)
   - Click "Save"

## Step 4: Wait one minute

GitHub builds. Then your app lives at:
```
https://maryjeiel.github.io/listahan/
```

## Step 5: Add to home screen (mobile only)

On your phone in Chrome:
1. Go to `https://maryjeiel.github.io/listahan/`
2. Tap menu (three dots, top right)
3. Tap "Add to Home screen"
4. App appears on your home screen
5. Tap to open. Works offline after first load.

## Updating later

1. Edit `index.html` in GitHub web editor or upload a new copy
2. Open the app twice on your phone: first open loads the old version (cached), second open gets the new version

## Troubleshooting

- **Blank page?** Wait 2 minutes, reload. GitHub Pages takes time to deploy.
- **Old version still showing?** Close the app (swipe it away), wait 10 seconds, reopen.
- **Camera/voice not working?** Must use Chrome or Edge. Safari doesn't support Web Speech API.

Done.
