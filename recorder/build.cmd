@echo off
setlocal
cd /d "%~dp0"
node icon.mjs || exit /b 1
rc /nologo recorder.rc || exit /b 1
cl /nologo /std:c++20 /utf-8 /EHsc /O2 /MT /W3 /permissive- /bigobj /guard:cf main.cpp recorder.res /Fe:MadMovieRecorder.exe /link /SUBSYSTEM:WINDOWS /DYNAMICBASE /NXCOMPAT /OPT:REF /OPT:ICF windowsapp.lib d3d11.lib dxgi.lib mfplat.lib mfreadwrite.lib mfuuid.lib mmdevapi.lib ole32.lib uuid.lib user32.lib gdi32.lib shell32.lib dwmapi.lib comctl32.lib
exit /b %errorlevel%
