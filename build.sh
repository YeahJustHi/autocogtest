#!/bin/sh
# Rebuilds index.html from src/ (all HTML, CSS and JS end up inline in index.html).
set -e
cd "$(dirname "$0")"
{ cat src/00-head.html; cat src/10-core.js src/20-tests.js src/30-data.js src/40-session.js src/50-screens.js src/60-history.js src/65-training.js src/70-selftest.js; printf '</script>\n</body>\n</html>\n'; } > index.html
