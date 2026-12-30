#!/bin/sh
# Packs the Chrome extension into serpdeck-extension.zip, which the SERP page offers for download.
# Run it after any change in this folder. The zip holds one folder, ready for "Load unpacked".
cd "$(dirname "$0")/.." || exit 1
T=$(mktemp -d) && mkdir "$T/serpdeck-extension" && cp extension/manifest.json extension/background.js extension/bridge.js extension/icon.png "$T/serpdeck-extension/"
rm -f serpdeck-extension.zip
(cd "$T" && find serpdeck-extension -exec touch -t 202601010000 {} + && zip -qrX "$OLDPWD/serpdeck-extension.zip" serpdeck-extension)
rm -rf "$T"; ls -l serpdeck-extension.zip
