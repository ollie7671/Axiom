@echo off
setlocal
pushd "%~dp0"
if not exist build mkdir build
echo Building AXIOM for Windows x64
nasm -v || goto fail
nasm -f bin -Wall -Werror -DTOOL runtime/pe.asm -o build/tool.bin || goto fail
nasm -f bin -Wall -Werror -DGAME runtime/pe.asm -o build/game.bin || goto fail
nasm -f bin -Wall -Werror -DREPLAY runtime/pe.asm -o build/replay.bin || goto fail
nasm -f bin -Wall -Werror compiler/axiom.asm -o build/axiom.axg || goto fail
nasm -f bin -Wall -Werror -DREPLAY compiler/axiom.asm -o build/replay.axg || goto fail
nasm -f bin -Wall -Werror tools/pack.asm -o build/pack.axg || goto fail
nasm -f bin -Wall -Werror tools/unpack.asm -o build/unpack.axg || goto fail
nasm -f bin -Wall -Werror -DSEED runtime/pe.asm -o build/seed.exe || goto fail
build\seed.exe build\axiom.axg build\axiom.exe || goto fail
build\axiom.exe build\axiom.axg build\stage2.exe || goto fail
fc.exe build\axiom.exe build\stage2.exe || goto fail
for %%G in (pack unpack replay) do (
    build\stage2.exe build\%%G.axg build\%%G.exe || goto fail
)
for %%G in (start skytrail sunfall rally box) do (
    build\pack.exe examples\%%G.ax build\%%G.axg || goto fail
    build\axiom.exe build\%%G.axg build\%%G.exe || goto fail
)
build\box.exe examples\size.txt build\box.obj || goto fail
echo Built and checked the compiler. Play build\skytrail.exe, build\sunfall.exe or build\rally.exe.
popd
exit /b 0
:fail
echo Build failed. Check the diagnostic above and make sure NASM is on PATH.
popd
exit /b 1
