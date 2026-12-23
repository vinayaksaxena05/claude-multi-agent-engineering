[CmdletBinding()]
param(
    [string]$TargetPath = (Get-Location).Path,
    [switch]$InstallPlugins,
    [ValidateSet('project', 'local', 'user')]
    [string]$PluginScope = 'project',
    [switch]$Yes,
    [switch]$Guard,
    [switch]$NoGuard,
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'
$sourceRoot = (Resolve-Path -LiteralPath $PSScriptRoot).Path
$python = Get-Command python -ErrorAction SilentlyContinue
if (-not $python) {
    $python = Get-Command py -ErrorAction SilentlyContinue
}
if (-not $python) {
    throw 'Python 3 is required. Install Python 3 and ensure python (or py) is on PATH.'
}

$installer = Join-Path $sourceRoot 'scripts/install_scaffold.py'
$argsList = @($installer, '--source', $sourceRoot, '--target', $TargetPath, '--plugin-scope', $PluginScope)
if ($InstallPlugins) { $argsList += '--install-plugins' }
if ($Yes) { $argsList += '--yes' }
if ($Guard) { $argsList += '--guard' }
if ($NoGuard) { $argsList += '--no-guard' }
if ($DryRun) { $argsList += '--dry-run' }

Write-Host 'Claude Multi-Agent Scaffold v1.2.0' -ForegroundColor Cyan
Write-Host "Source: $sourceRoot"
Write-Host "Target: $TargetPath"
if ($InstallPlugins) {
    Write-Host "Plugin installation enabled (scope: $PluginScope). Missing plugins will require confirmation unless -Yes is supplied." -ForegroundColor Yellow
}

if ($python.Source -like '*py.exe') {
    & $python.Source -3 @argsList
} else {
    & $python.Source @argsList
}
if ($LASTEXITCODE -ne 0) {
    throw "Scaffold installation failed with exit code $LASTEXITCODE."
}
