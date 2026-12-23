param([string]$Game = 'C:\Program Files (x86)\Steam\steamapps\common\Fallout 4')
$ErrorActionPreference = 'Stop'
$p = Split-Path -Parent $PSScriptRoot
# Folders searched for HUDFramework.psc, MCM.psc and the base game sources.
$sibling = Join-Path (Split-Path -Parent $p) 'ArousalHUD\References'
$folders = @($PSScriptRoot, "$p\References", "$sibling\Papyrus", "$sibling\MCM\Data\Scripts\Source\User",
    "$Game\Data\Scripts\Source\User", "$Game\Data\Scripts\Source", "$Game\Data\Scripts\Source\Base",
    "$sibling\Base") | Where-Object { Test-Path $_ }
foreach ($file in 'HUDFramework.psc', 'MCM.psc', 'Quest.psc', 'Institute_Papyrus_Flags.flg') {
    if (-not ($folders | Where-Object { Test-Path "$_\$file" })) { throw "$file not found. See Building in README.md" }
}
$flags = $folders | ForEach-Object { "$_\Institute_Papyrus_Flags.flg" } | Where-Object { Test-Path $_ } | Select-Object -First 1
$version = '1.2.0'
$mod = "$p\Build\MO2"
$out = "$mod\Scripts"
$zip = "$p\Build\Jacks_Arousal_HUD_v$version.zip"
$compiler = "$Game\Papyrus Compiler\PapyrusCompiler.exe"
if (-not (Test-Path $compiler)) { throw "PapyrusCompiler.exe not found in: $Game" }
$imports = $folders -join ';'
New-Item -ItemType Directory -Force $out | Out-Null
$pex = "$out\JAH_Controller.pex"
if (Test-Path $pex) { Remove-Item $pex }
Push-Location $PSScriptRoot
try {
    & $compiler JAH_Controller.psc "-i=$imports" "-f=$flags" "-o=$out" | Tee-Object "$p\Tests\papyrus.log"
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $pex)) { throw "Papyrus compiler failed ($LASTEXITCODE)" }
} finally {
    Pop-Location
}
if (Get-Command node -ErrorAction SilentlyContinue) {
    & node "$p\Tests\verify.cjs"
    if ($LASTEXITCODE -ne 0) { throw 'Offline checks failed' }
}
if (Test-Path $zip) { Remove-Item $zip }
& tar.exe -a -cf $zip -C $mod JacksArousalHUD.esp Scripts Interface MCM
if ($LASTEXITCODE -ne 0) { throw 'Could not create the ZIP' }
Write-Host ''
Write-Host "DONE: $zip"
