#!/usr/bin/env bash
# Start Bone from source, with Electron from the Nix dev shell.
# Extra arguments are passed to Electron.
cd "$(dirname "$0")" || exit 1
exec nix develop -c electron . "$@"
