#!/usr/bin/env bash
# The archive is built unsigned, and the export copies the app's rights from its signature.
# A temporary signature, without any identity, carries them until the export replaces it.
set -euo pipefail
app="$1/Products/Applications/App.app"
if [ -d "$app/Frameworks" ]; then
  for part in "$app"/Frameworks/*; do codesign --force --sign - "$part"; done
fi
codesign --force --sign - --entitlements ios/App/App/App.entitlements "$app"
codesign -d --entitlements - --xml "$app" 2>/dev/null | grep com.apple.developer.applesignin >/dev/null
echo "Droit « Se connecter avec Apple » présent dans l'archive."
