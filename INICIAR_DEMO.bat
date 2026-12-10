@echo off
chcp 65001 >nul
title Sensor de Estacionamiento - Puente Arduino a Supabase
cd /d "%~dp0"

echo ============================================================
echo   SENSOR DE ESTACIONAMIENTO INTELIGENTE - DEMO
echo ============================================================
echo.
echo  1. Abriendo el panel web en el navegador...
start "" "%~dp0web\index.html"
echo  2. Iniciando el puente (Arduino -^> Supabase)...
echo     Para terminar: cerrar esta ventana o Ctrl+C
echo.

python "%~dp0puente\puente_serial.py"

echo.
echo El puente se detuvo. Si hubo un error, leelo arriba.
pause
