# CogTest

A personal daily cognitive test app (PVT, 2-back, mental rotation, arithmetic) that runs as an installable web app in Chrome on Android. All data stays on the phone; it leaves only through Export.

## Install on the phone
1. Open the app's address in Chrome on Android.
2. Chrome menu → **Install app** (or **Add to Home screen**).
3. Open it once while online so it caches its files, then check it works in airplane mode.

## Files
- `index.html` – the whole app (HTML, CSS, JavaScript inline). Built from `src/` with `./build.sh`.
- `manifest.webmanifest`, `sw.js`, `icon-192.png`, `icon-512.png` – PWA files.
- `src/` – the same code split into parts for editing. Run `./build.sh` after changing anything in `src/`.

## Dev mode
Add `?dev=1` to the address: shows frame timing, a "Short tests" switch, and **Run self-tests** (section 13 of the spec).

## Releasing an update
Change `CACHE` in `sw.js` (and `APP_VERSION` / `CONFIG_VERSION` in `src/10-core.js` when relevant), rebuild, and push. Installed apps show "Update available" on the home screen and never update during a session.

## Hosting
- **GitHub Pages:** Settings → Pages → Deploy from a branch → `main`, `/ (root)`. Address: `https://<username>.github.io/<repo>/`.
- **GitLab Pages (alternative):** upload all files to a GitLab project, including `.gitlab-ci.yml`; the pipeline publishes them. Address is shown under Deploy → Pages.
