#!/bin/sh
set -eu
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"
if [ -f server/server.sh ]; then
    exec sh server/server.sh run "$@"
fi
exec sh ./server.sh run "$@"
