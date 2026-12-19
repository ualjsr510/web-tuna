@echo off
setlocal
cd /d "%~dp0"
echo ==============================================
echo   Subir la web de la tuna a GitHub
echo   Railway la vuelve a desplegar al recibirla
echo ==============================================
echo.
where git >nul 2>nul
if errorlevel 1 (
  echo No encuentro Git en este equipo. Instalalo desde https://git-scm.com
  goto fin
)
for /f "delims=" %%b in ('git rev-parse --abbrev-ref HEAD') do set RAMA=%%b
if /i not "%RAMA%"=="main" (
  echo Estas en la rama "%RAMA%" y no en main. No se ha subido nada.
  goto fin
)
git add -A
if errorlevel 1 goto error
git diff --cached --quiet
if errorlevel 1 (
  git commit -m "Correccion de errores: contratacion, tienda, panel, solicitudes y despliegue"
  if errorlevel 1 goto error
) else (
  echo No hay cambios nuevos que guardar. Compruebo si queda algo por subir.
)
git push origin main
if errorlevel 1 goto error
echo.
echo LISTO: codigo subido. Mira el despliegue en el panel de Railway.
goto fin
:error
echo.
echo HA FALLADO. No se ha completado la subida. Copia el mensaje de arriba y pasaselo a Claude.
:fin
echo.
pause
