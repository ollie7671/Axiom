#!/usr/bin/env bash
# Build the Windows binaries on an x86-64 Linux development machine.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p build
wine=${WINE:-wine}
nasm -v
for kind in tool game replay; do
    nasm -Wall -Werror -f bin -D"${kind^^}" runtime/pe.asm -o "build/$kind.bin"
done
nasm -Wall -Werror -f bin compiler/axiom.asm -o build/axiom.axg
nasm -Wall -Werror -f bin -DREPLAY compiler/axiom.asm -o build/replay.axg
for tool in pack unpack; do
    nasm -Wall -Werror -f bin "tools/$tool.asm" -o "build/$tool.axg"
done
nasm -Wall -Werror -f bin -DSEED runtime/pe.asm -o build/seed.exe
"$wine" build/seed.exe build/axiom.axg build/axiom.exe
"$wine" build/axiom.exe build/axiom.axg build/stage2.exe
cmp build/axiom.exe build/stage2.exe
for graph in pack unpack replay; do
    "$wine" build/stage2.exe "build/$graph.axg" "build/$graph.exe"
done
for graph in start skytrail sunfall rally box; do
    "$wine" build/pack.exe "examples/$graph.ax" "build/$graph.axg"
    "$wine" build/axiom.exe "build/$graph.axg" "build/$graph.exe"
done
"$wine" build/box.exe examples/size.txt build/box.obj
echo 'Compiler fixed point verified. Windows games and tools are in build/.'
