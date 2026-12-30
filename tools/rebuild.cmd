@echo off
setlocal
pushd "%~dp0"
if not exist rebuilt mkdir rebuilt
axiom.exe graphs\axiom.axg rebuilt\axiom.exe || goto fail
fc.exe axiom.exe rebuilt\axiom.exe || goto fail
for %%G in (pack unpack replay) do (
    rebuilt\axiom.exe graphs\%%G.axg rebuilt\%%G.exe || goto fail
    fc.exe %%G.exe rebuilt\%%G.exe || goto fail
)
for %%G in (start skytrail sunfall rally box) do (
    rebuilt\pack.exe examples\%%G.ax rebuilt\%%G.axg || goto fail
    rebuilt\axiom.exe rebuilt\%%G.axg rebuilt\%%G.exe || goto fail
)
rebuilt\box.exe examples\size.txt rebuilt\box.obj || goto fail
echo Rebuilt compiler, tools, games and model in rebuilt.
popd
exit /b 0
:fail
echo Could not finish rebuilding. See the message above.
popd
exit /b 1
