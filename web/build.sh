#!/usr/bin/env bash
# From a source checkout with NASM, Wine, Node and web dependencies installed.
set -euo pipefail
cd "$(dirname "$0")/.."
./build.sh
wine=${WINE:-wine}
nasm -Wall -Werror -f bin compiler/wasm.asm -o build/wasm.axg
"$wine" build/axiom.exe build/wasm.axg build/wasm.exe
"$wine" build/pack.exe examples/dustwake.ax build/dustwake.axg
"$wine" build/axiom.exe build/dustwake.axg build/dustwake.exe
for graph in pack wasm axiom box start dustwake; do
    "$wine" build/wasm.exe "build/$graph.axg" "build/$graph.wasm"
done
node web/build.mjs
