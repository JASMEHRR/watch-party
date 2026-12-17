#!/bin/bash
# Start OnePieceIt Camera on a Mac: double-click this file. The first start installs what it needs (a few minutes).
cd "$(dirname "$0")" || exit 1
if ! command -v npm >/dev/null 2>&1; then
  echo "First install Node.js from https://nodejs.org (the LTS download), then double-click this file again."
  read -r -n 1 -p "Press any key to close."
  exit 1
fi
[ -d ../node_modules ] || (cd .. && npm install) || exit 1
[ -d node_modules ] || npm install || exit 1
npm start
