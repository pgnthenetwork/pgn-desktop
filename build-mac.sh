#!/bin/bash
# 🍎 Build PGN for Mac (PGN.dmg, works on Intel and Apple-silicon Macs).
# Paste this one line into Terminal:
#   curl -fsSL https://raw.githubusercontent.com/pgnthenetwork/pgn-desktop/main/build-mac.sh | bash
# If a "Developer ID Application" certificate is on this Mac, the program is signed and checked by Apple (notarized).
# Your Apple ID details are typed here in Terminal only. They are never saved or uploaded.
set -e
say() { printf "\n\033[1m%s\033[0m\n" "$1"; }
stop() { printf "\n❌ %s\n\n" "$1"; exit 1; }

[ "$(uname)" = "Darwin" ] || stop "This script only runs on a Mac."
cd "$HOME"
WORK="$HOME/PGN-build"

say "📥 Downloading the newest PGN program files…"
mkdir -p "$WORK"
curl -fsSL https://github.com/pgnthenetwork/pgn-desktop/archive/refs/heads/main.tar.gz | tar -xz -C "$WORK" --strip-components=1 \
  || stop "Couldn't download PGN from GitHub. Check your internet and try again."
cd "$WORK"

# Node.js: use the Mac's own if it's new enough, otherwise a private copy just for this build (no password needed)
NODE_OK=""
if command -v node >/dev/null 2>&1; then
  [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 20 ] && NODE_OK=1
fi
if [ -z "$NODE_OK" ]; then
  say "📦 Getting Node.js (only used for this build)…"
  ARCH=$([ "$(uname -m)" = "arm64" ] && echo arm64 || echo x64)
  NV="v22.12.0"
  mkdir -p "$HOME/.pgn-node"
  curl -fsSL "https://nodejs.org/dist/$NV/node-$NV-darwin-$ARCH.tar.gz" | tar -xz -C "$HOME/.pgn-node" --strip-components=1 \
    || stop "Couldn't download Node.js. Check your internet and try again."
  export PATH="$HOME/.pgn-node/bin:$PATH"
fi

say "🔧 Installing the build tools (first time takes a few minutes)…"
npm install --no-audit --no-fund --loglevel=error || stop "Installing the build tools failed. Run the line again; if it keeps failing, send Rio's helper the text above."

EXTRA=()
ID=$(security find-identity -v -p codesigning 2>/dev/null | grep "Developer ID Application" | head -1 | sed -E 's/.*"Developer ID Application: (.*)"/\1/' || true)
if [ -n "$ID" ]; then
  say "🔏 Found your Apple certificate: $ID"
  echo "To have Apple check PGN (no more warnings for supporters), enter your Apple details."
  echo "Press Return on an empty line to skip and build signed-only."
  read -r -p "Apple ID email: " APPLE_ID < /dev/tty || true
  if [ -n "$APPLE_ID" ]; then
    read -r -s -p "App-specific password (from appleid.apple.com, hidden while typing): " APPLE_APP_SPECIFIC_PASSWORD < /dev/tty; echo
    read -r -p "Team ID (10 letters/numbers, from developer.apple.com → Membership): " APPLE_TEAM_ID < /dev/tty
    export APPLE_ID APPLE_APP_SPECIFIC_PASSWORD APPLE_TEAM_ID
    EXTRA+=("-c.mac.notarize=true")
  fi
  EXTRA+=("-c.mac.identity=$ID" "-c.mac.hardenedRuntime=true")
else
  say "ℹ️  No Apple certificate found, so this build is unsigned (supporters see a one-time \"Open Anyway\" step)."
  export CSC_IDENTITY_AUTO_DISCOVERY=false
fi

say "🍎 Building PGN for Mac… (5–10 minutes)"
npx electron-builder --mac --publish never "${EXTRA[@]}" || stop "The Mac build failed. Scroll up for the reason, or send the text above to Rio's helper."
unset APPLE_APP_SPECIFIC_PASSWORD

[ -f dist/PGN.dmg ] || stop "The build finished but PGN.dmg wasn't made."
say "✅ Done! PGN.dmg is ready in $WORK/dist"
echo "Next: on GitHub open github.com/pgnthenetwork/pgn-desktop/releases → newest release → ✏️ Edit → drag PGN.dmg into the box → Update release."
open "$WORK/dist"
