# Stop stray Next dev for this repo, clean .next, start dev (Turbopack).
$ErrorActionPreference = "SilentlyContinue"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Set-Location $root

function Stop-ListenersOnPort([int]$port) {
  $matches = netstat -ano | Select-String "LISTENING" | Select-String ":$port\s"
  foreach ($line in $matches) {
    $parts = ($line.ToString().Trim() -split '\s+')
    $procId = [int]$parts[-1]
    if ($procId -gt 0) {
      Write-Host "Stopping PID $procId (port $port)"
      Stop-Process -Id $procId -Force
    }
  }
}

foreach ($port in 3000..3015) {
  Stop-ListenersOnPort $port
}

Get-CimInstance Win32_Process -Filter "Name='node.exe'" | ForEach-Object {
  $cmd = $_.CommandLine
  if (-not $cmd) { return }
  if ($cmd -notlike "*$root*") { return }
  if ($cmd -like "*next*dev*" -or $cmd -like "*start-server*" -or $cmd -like "*turbopack*") {
    Write-Host "Stopping node PID $($_.ProcessId)"
    Stop-Process -Id $_.ProcessId -Force
  }
}

Start-Sleep -Seconds 2

foreach ($port in 3000..3015) {
  Stop-ListenersOnPort $port
}

npm run clean
npm run dev