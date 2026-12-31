@echo off
setlocal
pushd "%~dp0.."
call build.cmd || goto fail
nasm -Wall -Werror -f bin compiler/wasm.asm -o build/wasm.axg || goto fail
build\axiom.exe build\wasm.axg build\wasm.exe || goto fail
build\pack.exe examples\dustwake.ax build\dustwake.axg || goto fail
build\axiom.exe build\dustwake.axg build\dustwake.exe || goto fail
for %%G in (pack wasm axiom box start dustwake) do (
    build\wasm.exe build\%%G.axg build\%%G.wasm || goto fail
)
node web/build.mjs || goto fail
echo Open build\Dustwake.html in your browser.
popd
exit /b 0
:fail
echo Build failed. Check the diagnostic and see docs\build.md for dependencies.
popd
exit /b 1
