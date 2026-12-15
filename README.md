# CogTest

A personal daily cognitive test app (PVT, 2-back, mental rotation, arithmetic) that runs as an installable web app on Android (Firefox or Chrome). All data stays on the phone; it leaves only through Export.

## Install on the phone
1. Open the app's address in Firefox (or Chrome) on Android.
2. Firefox: menu (⋮) → **Add app to Home screen** (may be called **Install**). Chrome: menu → **Install app**.
3. Open it once while online so it caches its files, then check it works in airplane mode.

## Files
- `index.html` – the whole app (HTML, CSS, JavaScript inline). Built from `src/` with `./build.sh`.
- `manifest.webmanifest`, `sw.js`, `icon-192.png`, `icon-512.png` – PWA files.
- `src/` – the same code split into parts for editing. Run `./build.sh` after changing anything in `src/`.

## Training
The Training screen has adaptive skill drills for maths and physics: mental arithmetic, fractions, algebra (linear equations, expanding, quadratic roots, 2×2 systems), matrices (determinants, matrix × vector, matrix × matrix up to 3×3), calculus (derivatives at a point, definite integrals), orders of magnitude (scientific notation) and the unit circle. Each drill moves up a level after 3 correct answers in a row and down after 2 wrong. Training is stored separately (`training.csv` in exports) and never affects the morning test's baseline.

## Dev mode
Add `?dev=1` to the address: shows frame timing, a "Short tests" switch, and **Run self-tests** (section 13 of the spec).

## Releasing an update
Change `CACHE` in `sw.js` (and `APP_VERSION` / `CONFIG_VERSION` in `src/10-core.js` when relevant), rebuild, and push. Installed apps show "Update available" on the home screen and never update during a session.

## Hosting
- **Netlify or Cloudflare Pages (works with a private repo, free):** import this GitHub repo, leave the build command empty, publish directory `.` (root). Every push redeploys.
- **GitHub Pages:** needs a public repo on a free account. Settings → Pages → Deploy from a branch → `main`, `/ (root)`. Address: `https://<username>.github.io/<repo>/`.
- **GitLab Pages (alternative):** upload all files to a GitLab project, including `.gitlab-ci.yml`; the pipeline publishes them. Address is shown under Deploy → Pages.
