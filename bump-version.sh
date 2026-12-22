#!/bin/sh
# GitHub Pages lets browsers cache files for 10 minutes. Run this before each commit
# so every page load asks for the new files: it stamps ?v=<time> on all imports.
V=$(date +%Y%m%d%H%M)
sed -i -E "s#((from |import\()'(\.|\.\./analytics/js)/[a-z0-9]+\.js)(\?v=[0-9]+)?'#\1?v=$V'#g" js/*.js
sed -i -E "s#(src=\"js/app\.js)(\?v=[0-9]+)?\"#\1?v=$V\"#; s#(href=\"styles\.css)(\?v=[0-9]+)?\"#\1?v=$V\"#" index.html privacy.html
echo "version $V"
