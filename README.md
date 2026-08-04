# Listahan Rebuilt

Single-file bookkeeping app for sari-sari store owners. Camera. Voice entry. Offline first. No API keys. Free.

## What's new (August 2026)

Rebuilt from Tindahan with three major changes:

1. **Camera capture** (📷 button in Buy section)
   - Take live photos of receipts on your phone
   - Attach photos as reference when recording purchases
   - Works offline, no cloud upload
   - Tap photo to delete

2. **Voice entry** (🎤 button in Quick section)
   - Speak in Tagalog: "2 kilo rice, 150 pesos"
   - Browser transcribes using Web Speech API (free, no key)
   - Works in Chrome/Edge on Android
   - Saves as quick entries for reference

3. **Simpler UI**
   - Five focused sections, not tabs within tabs
   - Stronger mobile UX (bigger buttons, clear feedback)
   - No Google API key needed
   - Faster, fewer clicks per action

## How it works

**Data lives on your phone.** Everything saves to localStorage. No sign-up, no account, no cloud. Backup as JSON anytime.

**Five sections:**
- **Store**: Record cash at closing, see today's cash history
- **Products**: Add your 20 fastest sellers with cost and sell price
- **Count**: Count the shelf monthly, see history
- **Buy**: Log purchases, snap receipts, see spending
- **Quick**: Voice entry for notes, recent entries

**No API keys.** Camera is your phone's native camera. Voice is your phone's native speech-to-text.

## Deploy to GitHub Pages (on your phone)

1. Go to **github.com**, create a public repository called `listahan` (if you don't have one)
2. Copy this `index.html` file to your repo
3. Go to Settings → Pages → Build and deployment
   - Source: Deploy from a branch
   - Branch: main, folder: / (root)
   - Save
4. Open `https://yourusername.github.io/listahan/` on your phone
5. In Chrome, tap menu → Add to Home Screen. Opens like an app, works offline.

## Backup and restore

**Settings** → Download backup saves a `.json` file.

To restore:
1. Settings → Restore from backup
2. Pick the `.json` file you saved

Paper book stays separate. App is a helper only.

## Browser support

- Chrome/Edge on Android: Full support (camera, voice)
- Chrome/Edge on desktop: Full except camera facingMode
- Safari: No Web Speech API, camera works

If your phone browser doesn't support voice, tap the camera button instead or just type entries.

## Files

- `index.html` - the whole app, single file
- No other files needed

## For the applications

You're using this as proof:
- Store is less than one year old (started Lala, Lanao del Norte)
- Run it daily with offline PWA (no signal)
- Testing: Does bookkeeping tool (free + offline) help sari-sari owners track money?
- Next: Survey adjacent stores, aggregate demand for distributor

The hypothesis is testable, the tech proves it works offline, the code is clean.
