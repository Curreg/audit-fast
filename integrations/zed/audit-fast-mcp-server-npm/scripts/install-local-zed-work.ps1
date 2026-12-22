$ErrorActionPreference = "Stop"

$src = Split-Path -Parent $PSScriptRoot
$dst = Join-Path $env:LOCALAPPDATA "Zed\extensions\work\audit-fast-mcp-server\node_modules\@curreg\audit-fast-mcp-server"

New-Item -ItemType Directory -Force -Path $dst | Out-Null

foreach ($item in @("package.json", "bin", "lib", "README.md", "LICENSE", "SECURITY.md")) {
    $from = Join-Path $src $item
    if (Test-Path $from) {
        Copy-Item -Path $from -Destination $dst -Recurse -Force
    }
}

Write-Host "Staged @curreg/audit-fast-mcp-server at: $dst" -ForegroundColor Green
Write-Host "Now click 'Install Dev Extension' in Zed and pick the audit-fast-mcp-server/ folder." -ForegroundColor Cyan
