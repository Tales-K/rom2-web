@echo off
rem Abre o jogo web: sobe o servidor do Vite (janela minimizada "Allods 2 - servidor"; fechar ela desliga o jogo)
rem se ainda nao estiver no ar e abre http://127.0.0.1:5173/ no navegador padrao. O atalho da area de trabalho aponta para ca.
setlocal
set "URL=http://127.0.0.1:5173/"
cd /d "%~dp0..\game"
%SystemRoot%\System32\curl.exe -s -o nul "%URL%" && goto abrir
start "Allods 2 - servidor" /min cmd /c npm run dev
set /a n=0
:espera
%SystemRoot%\System32\timeout.exe /t 1 /nobreak >nul
%SystemRoot%\System32\curl.exe -s -o nul "%URL%" && goto abrir
set /a n+=1
if %n% lss 90 goto espera
echo O servidor nao respondeu em 90 s. Veja a janela "Allods 2 - servidor".
pause
exit /b 1
:abrir
start "" "%URL%"
