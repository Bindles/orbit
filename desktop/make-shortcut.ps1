# Puts Orbit on the Desktop and in the Start menu, with the Orbit icon.
# Run once after `cargo build --release`:
#   powershell -NoProfile -ExecutionPolicy Bypass -File desktop\make-shortcut.ps1

$ErrorActionPreference = 'Stop'

$root = Split-Path -Parent $PSScriptRoot
$exe = Join-Path $PSScriptRoot 'target\release\orbit.exe'
$icon = Join-Path $PSScriptRoot 'icon.ico'

if (-not (Test-Path $exe)) {
    Write-Error "Build the app first:  cd desktop; cargo build --release"
}

$shell = New-Object -ComObject WScript.Shell

$targets = @(
    (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Orbit.lnk'),
    (Join-Path ([Environment]::GetFolderPath('StartMenu')) 'Programs\Orbit.lnk')
)

foreach ($link in $targets) {
    $shortcut = $shell.CreateShortcut($link)
    $shortcut.TargetPath = $exe
    $shortcut.WorkingDirectory = $PSScriptRoot
    $shortcut.Description = 'Orbit Preview - your circle, one tap away'
    if (Test-Path $icon) { $shortcut.IconLocation = $icon }
    $shortcut.Save()
    Write-Host "Created $link"
}

Write-Host ''
Write-Host "Orbit is on your desktop and in the Start menu."
Write-Host "Pin it to the taskbar: right-click the icon, then 'Pin to taskbar'."
