@echo off
rem Abre una copia local del Planificador de minutas ICBF (la misma página que se publica en GitHub Pages).
rem Sirve para probar cambios antes de subirlos. Cierre esta ventana para detenerlo.
rem Ojo: los datos del navegador en http://localhost:8765 son distintos de los del sitio publicado.
cd /d "%~dp0"
set PY=python
if exist ".venv\Scripts\python.exe" set PY=.venv\Scripts\python.exe
start "" http://localhost:8765/
%PY% -m http.server 8765 -d docs
if errorlevel 1 pause
