# Keep dependency caches, browser downloads and child-process temporary files on this drive.
$workspaceCache = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..\.cache'))
foreach ($name in @('tmp', 'npm', 'xdg', 'local', 'roaming', 'playwright')) {
  New-Item -ItemType Directory -Force -Path (Join-Path $workspaceCache $name) | Out-Null
}
$env:TEMP = Join-Path $workspaceCache 'tmp'
$env:TMP = $env:TEMP
$env:TMPDIR = $env:TEMP
$env:npm_config_cache = Join-Path $workspaceCache 'npm'
$env:XDG_CACHE_HOME = Join-Path $workspaceCache 'xdg'
$env:LOCALAPPDATA = Join-Path $workspaceCache 'local'
$env:APPDATA = Join-Path $workspaceCache 'roaming'
$env:PLAYWRIGHT_BROWSERS_PATH = Join-Path $workspaceCache 'playwright'
