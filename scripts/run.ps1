# Start the AIOP dev stack: backend on :8000, frontend on :5173.
# Ctrl+C stops both. Requires backend/.venv and frontend/node_modules.
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

$backend = Start-Process -WorkingDirectory "$root\backend" `
  -FilePath "$root\backend\.venv\Scripts\python.exe" `
  -ArgumentList '-m','uvicorn','app.main:app','--port','8000' `
  -NoNewWindow -PassThru

$frontend = Start-Process -WorkingDirectory "$root\frontend" `
  -FilePath 'npm.cmd' `
  -ArgumentList 'run','dev' `
  -NoNewWindow -PassThru

Write-Host "backend  http://localhost:8000  (pid $($backend.Id))"
Write-Host "frontend http://localhost:5173   (pid $($frontend.Id))"
Write-Host "Ctrl+C stops both"

trap {
  taskkill /PID $backend.Id /T /F 2>$null
  taskkill /PID $frontend.Id /T /F 2>$null
  exit
}

# If the backend exits on its own (port busy, crash), take the frontend down with it.
Wait-Process -Id $backend.Id
taskkill /PID $frontend.Id /T /F 2>$null | Out-Null
