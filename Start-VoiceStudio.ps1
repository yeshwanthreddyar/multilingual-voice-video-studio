param([ValidateRange(1024,65535)][int]$Port = 8026)
$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$VenvPython = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (-not (Test-Path -LiteralPath $VenvPython)) {
    if (Get-Command py -ErrorAction SilentlyContinue) { & py -3 -m venv .venv }
    else { & python -m venv .venv }
    if ($LASTEXITCODE -ne 0) { throw 'Could not create the Python virtual environment.' }
}
& $VenvPython -c 'import importlib.util as u, sys; sys.exit(not (u.find_spec("PIL") and u.find_spec("espeakng_loader") and u.find_spec("imageio_ffmpeg")))'
if ($LASTEXITCODE -ne 0) {
    & $VenvPython -m pip install -r requirements.txt
    if ($LASTEXITCODE -ne 0) { throw 'Could not install the Python requirements.' }
}
if ((Test-Path -LiteralPath (Join-Path $PSScriptRoot '.studio-model')) -or $env:STUDIO_OLLAMA_MODEL) {
    try { $null = Invoke-RestMethod 'http://127.0.0.1:11434/api/tags' -TimeoutSec 2 }
    catch {
        $ollama = Get-Command ollama -ErrorAction SilentlyContinue
        if ($ollama) { Start-Process -FilePath $ollama.Source -ArgumentList 'serve' -WindowStyle Hidden }
        else { Write-Warning 'Ollama is unavailable. Sample and script modes still work.' }
    }
}
& $VenvPython studio.py --port $Port
