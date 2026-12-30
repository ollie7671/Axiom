#!/usr/bin/env bash
# Package only deliberate Windows deliverables. Run after build and tests.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d build/bundle.XXXXXXXX)
kit="$work/AXIOM"
mkdir -p "$kit"/{docs,examples,graphs}
for app in axiom pack unpack replay start skytrail sunfall rally box; do
    cp "build/$app.exe" "$kit/"
    cp "build/$app.axg" "$kit/graphs/"
done
cp docs/{axg1.json,axg1.md,guide.md,build.md} "$kit/docs/"
mkdir -p "$kit"/{bootstrap,compiler,runtime,tools,tests}
cp bootstrap/*.inc "$kit/bootstrap/"
cp compiler/*.{asm,inc} "$kit/compiler/"
cp runtime/*.{asm,inc} "$kit/runtime/"
cp tools/*.{asm,inc} "$kit/tools/"
cp tests/verify.py "$kit/tests/"
cp build.sh "$kit/"
sed 's/\r$//;s/$/\r/' build.cmd > "$kit/build.cmd"
cp examples/{start.ax,skytrail.ax,skytrail.keys,sunfall.ax,rally.ax,box.ax,size.txt,flight.keys} "$kit/examples/"
for file in make.cmd rebuild.cmd START-HERE.txt SKYTRAIL.txt; do
    sed 's/\r$//;s/$/\r/' "tools/$file" > "$kit/$file"
done
mkdir -p "$work/Skytrail/source"
cp build/skytrail.exe "$work/Skytrail/"
cp "$kit/SKYTRAIL.txt" "$work/Skytrail/README.txt"
cp examples/skytrail.ax "$work/Skytrail/source/"
(
    cd "$work"
    export TZ=UTC LC_ALL=C
    find AXIOM Skytrail -type f -exec chmod 644 {} +
    chmod 755 AXIOM/build.sh
    find AXIOM Skytrail -type f -exec touch -t 200001010000 {} +
    find AXIOM -type f | sort | zip -X -q kit.zip -@
    find Skytrail -type f | sort | zip -X -q skytrail.zip -@
)
mv "$work/kit.zip" build/AXIOM-Game-Kit-win64.zip
mv "$work/skytrail.zip" build/Skytrail-Windows-x64.zip
sha256sum build/AXIOM-Game-Kit-win64.zip build/Skytrail-Windows-x64.zip
