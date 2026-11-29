@echo off
chcp 65001 >nul
echo ============================================================================
echo  DESPLIEGUE AUTOMATICO EN XAMPP (C:\xampp\htdocs\tuna)
echo ============================================================================

if not exist "C:\xampp\htdocs" (
    echo [ERROR] No se encontro C:\xampp\htdocs en este equipo.
    pause
    exit /b 1
)

echo Copiando/sincronizando proyecto en C:\xampp\htdocs\tuna ...
robocopy "%~dp0." "C:\xampp\htdocs\tuna" /MIR /XD .git wireframes_tuna diagramas_tuna_png arboles mockup >nul

echo.
echo [OK] Proyecto publicado en C:\xampp\htdocs\tuna
echo 1. Abre XAMPP Control Panel e inicia Apache y MySQL.
echo    (Nota: Si tienes el servicio Windows MySQL80 ocupando el puerto 3306,
echo     detenlo o configura tu clave root en http://localhost/tuna/install.php)
echo 2. Abre en el navegador:
echo      - Diagnóstico e instalador BD: http://localhost/tuna/install.php
echo      - Portal Web Principal:        http://localhost/tuna/
echo ============================================================================
pause
