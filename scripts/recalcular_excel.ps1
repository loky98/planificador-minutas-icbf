# Abre un libro en Excel (invisible), recalcula todas las fórmulas y guarda.
# Uso: powershell -ExecutionPolicy Bypass -File scripts\recalcular_excel.ps1 -Ruta "Maestro_Plan_Alimentacion.xlsx"
param([Parameter(Mandatory = $true)][string]$Ruta)
$full = (Resolve-Path $Ruta).Path
$xl = New-Object -ComObject Excel.Application
$xl.Visible = $false
$xl.DisplayAlerts = $false
try {
    $wb = $xl.Workbooks.Open($full)
    $xl.CalculateFull()
    $wb.Save()
    $wb.Close($false)
    Write-Output "Recalculado: $full"
}
finally {
    $xl.Quit()
    [System.Runtime.InteropServices.Marshal]::ReleaseComObject($xl) | Out-Null
}
