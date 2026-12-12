@echo off
pushd "%~dp0"
chcp 65001 >nul
echo ============================================================================
echo  DESPLIEGUE AUTOMATICO EN XAMPP (C:\xampp\htdocs\tuna)
echo ============================================================================

if not exist "C:\xampp\htdocs" (
    echo [ERROR] No se encontro C:\xampp\htdocs en este equipo.
    popd
    pause
    exit /b 1
)

echo Copiando/sincronizando proyecto en C:\xampp\htdocs\tuna ...
robocopy . "C:\xampp\htdocs\tuna" /MIR /XD .git wireframes_tuna diagramas_tuna_png arboles mockup *_uploads storage /XF db.local.php >nul

echo.
echo [OK] Proyecto publicado en C:\xampp\htdocs\tuna
echo  - Diagnostico e instalador BD: http://localhost/tuna/install.php
echo  - Portal Web Principal:        http://localhost/tuna/
echo ============================================================================
popd
pause
