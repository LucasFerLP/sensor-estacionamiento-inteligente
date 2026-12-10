@echo off
chcp 65001 >nul
title Sensor de Estacionamiento - Puente Arduino a Supabase
cd /d "%~dp0"

echo ============================================================
echo   SENSOR DE ESTACIONAMIENTO INTELIGENTE - DEMO
echo ============================================================
echo.

rem Busca Python ("py" es el lanzador que instala python.org)
set PY=
where py >nul 2>nul && set PY=py
if not defined PY ( where python >nul 2>nul && set PY=python )
if not defined PY (
  echo  ERROR: no se encontro Python en esta PC.
  echo  Instalalo desde python.org y tilda "Add python.exe to PATH".
  pause
  exit /b 1
)

echo  1. Verificando librerias (la primera vez tarda un poco)...
%PY% -m pip install -q --disable-pip-version-check -r "%~dp0puente\requirements.txt"

echo  2. Abriendo el panel web en el navegador...
start "" "%~dp0web\index.html"

echo  3. Iniciando el puente (Arduino -^> Supabase)...
echo     Para terminar: cerrar esta ventana o Ctrl+C
echo.
%PY% "%~dp0puente\puente_serial.py"

echo.
echo El puente se detuvo. Si hubo un error, leelo arriba.
pause
