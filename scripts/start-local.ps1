param([switch]$Install)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $projectRoot
if (-not (Test-Path -LiteralPath '.env')) { throw 'Crie .env a partir de .env.example e configure usuário, senha e chaves antes de iniciar.' }
if ($Install -or -not (Test-Path -LiteralPath '.venv/Scripts/python.exe')) {
    python -m venv .venv
    & '.venv/Scripts/python.exe' -m pip install -r requirements.txt
    if ($LASTEXITCODE -ne 0) { throw 'Falha ao instalar dependências Python.' }
}
if (-not (Test-Path -LiteralPath 'dist/index.html')) { throw 'Execute pnpm install --frozen-lockfile e pnpm build antes de iniciar o servidor local.' }
New-Item -ItemType Directory -Force 'data' | Out-Null
$localBindHost = '127.0.0.1'
$localHostSetting = Get-Content -LiteralPath '.env' | Where-Object { $_ -match '^LOCAL_HOST=' } | Select-Object -Last 1
if ($localHostSetting) { $localBindHost = $localHostSetting.Substring('LOCAL_HOST='.Length).Trim().Trim('"').Trim("'") }
if ($localBindHost -notin @('127.0.0.1', '127.0.0.2', 'localhost')) { throw 'LOCAL_HOST deve ser 127.0.0.1, 127.0.0.2 ou localhost. Para acesso em rede, configure um proxy HTTPS com o administrador.' }
& '.venv/Scripts/python.exe' -m uvicorn server.main:app --host $localBindHost --port 80 --env-file .env
