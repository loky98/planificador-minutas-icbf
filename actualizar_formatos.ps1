# Regenera los formatos ICBF desde Maestro_Plan_Alimentacion.xlsx.
# 1) Recalcula el maestro  2) Genera los archivos en Salida\  3) Los recalcula en Excel  4) Valida
# Uso (desde esta carpeta):
#   powershell -ExecutionPolicy Bypass -File .\actualizar_formatos.ps1               # todos los grupos activos
#   powershell -ExecutionPolicy Bypass -File .\actualizar_formatos.ps1 -Grupo 1-3a   # solo un grupo
#   powershell -ExecutionPolicy Bypass -File .\actualizar_formatos.ps1 -Grupo 6-8,9-11
# Cierre el maestro y los archivos de Salida en Excel antes de ejecutarlo.
param([string[]]$Grupo = @())
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
$env:PYTHONIOENCODING = "utf-8"
$argsGrupo = @()
foreach ($g in ($Grupo -join ",").Split(",")) { if ($g.Trim()) { $argsGrupo += @("--grupo", $g.Trim()) } }

Write-Host "1/4 Recalculando el maestro..."
& powershell -ExecutionPolicy Bypass -File scripts\recalcular_excel.ps1 -Ruta "Maestro_Plan_Alimentacion.xlsx"

Write-Host "2/4 Generando formatos..."
$json = python scripts\generar_formatos.py @argsGrupo
if ($LASTEXITCODE -ne 0) { throw "Falló la generación" }
$res = ($json -join "`n") | ConvertFrom-Json
foreach ($a in $res.avisos) { Write-Host "  AVISO: $a" -ForegroundColor Yellow }

Write-Host "3/4 Recalculando archivos de Salida..."
foreach ($f in $res.archivos) {
    & powershell -ExecutionPolicy Bypass -File scripts\recalcular_excel.ps1 -Ruta $f
}

Write-Host "4/4 Validando..."
python scripts\validar_salida.py @argsGrupo
