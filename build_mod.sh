#!/usr/bin/env bash
set -e

if [ ! -d "node_modules" ]; then
  npm ci
fi

npm run build

#if [ -d "/mnt/c/Users/Christian Peikert/AppData/Local/FoundryVTT/Data/systems" ]; then
#  SYSTEMS="/mnt/c/Users/Christian Peikert/AppData/Local/FoundryVTT/Data/systems"
#elif [ -d "/c/Users/Christian Peikert/AppData/Local/FoundryVTT/Data/systems" ]; then
#  SYSTEMS="/c/Users/Christian Peikert/AppData/Local/FoundryVTT/Data/systems"
#else
##  echo "Foundry systems path not found."
##  exit 1
#fi

#TARGET="$SYSTEMS/sr3e"

#rm -rf "$TARGET"
#mkdir -p "$SYSTEMS"
#cp -r "$(pwd)" "$SYSTEMS/"

echo "Build complete. Copy the contents of dist/ to your FoundryVTT Data/systems/sr3e directory."