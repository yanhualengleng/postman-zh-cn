# Windows PowerShell 5.1+. Creating this shortcut never installs or launches Postman.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

function New-ChinesePostmanShortcut {
    param([string[]] $Arguments, [string] $Project, [string] $Desktop, $Shell)
    if ($Arguments.Count -ne 0 -and
        ($Arguments.Count -ne 2 -or $Arguments[0] -ne '--path' -or [string]::IsNullOrWhiteSpace($Arguments[1]))) {
        throw 'Use create-shortcut.bat [--path <Postman directory>].'
    }
    $launcher = Join-Path $Project 'scripts\launch.ps1'
    if (-not (Test-Path -LiteralPath $launcher -PathType Leaf)) { throw 'Missing repository launcher.' }
    $target = Join-Path $PSHOME 'powershell.exe'
    $shortcutArguments = '-NoLogo -NoProfile -ExecutionPolicy Bypass -File "' + $launcher + '" launch-shortcut'
    if ($Arguments.Count -eq 2) {
        # Persist an absolute root, not the currently installed app-* version, when
        # the user supplies a Postman root. The launcher discovers versions each time.
        $installRoot = [IO.Path]::GetFullPath($Arguments[1])
        if ($installRoot.Contains('"')) { throw 'The installation path cannot contain quotes.' }
        $shortcutArguments += ' --path "' + $installRoot.TrimEnd('\') + '"'
    }
    if (-not (Test-Path -LiteralPath $Desktop -PathType Container)) { throw 'Desktop directory is unavailable.' }
    $name = 'Postman ' + [char]0x4e2d + [char]0x6587 + '.lnk'
    $destination = Join-Path $Desktop $name
    $description = 'postman-zh-cn managed launcher'
    if (Test-Path -LiteralPath $destination) {
        $existing = $Shell.CreateShortcut($destination)
        # Only replace shortcuts created by this tool. An unrelated shortcut with
        # the same friendly name is preserved, as is the official Postman.lnk.
        if ($existing.Description -ne $description) { throw 'A different shortcut already uses this name; it was not overwritten.' }
    }
    $shortcut = $Shell.CreateShortcut($destination)
    $shortcut.TargetPath = $target
    $shortcut.Arguments = $shortcutArguments
    $shortcut.WorkingDirectory = $Project
    $shortcut.Description = $description
    $shortcut.WindowStyle = 1
    $shortcut.IconLocation = (Join-Path $env:SystemRoot 'System32\shell32.dll') + ',2'
    $shortcut.Save()
    Write-Host ('Shortcut ready: ' + $destination)
    Write-Host 'Keep the repository in place. The official Postman shortcut was not changed.'
}

# Dot-sourcing defines the function only, allowing isolated tests without COM or desktop writes.
if ($MyInvocation.InvocationName -ne '.') {
    try {
        $desktop = [Environment]::GetFolderPath([Environment+SpecialFolder]::DesktopDirectory)
        $shell = New-Object -ComObject WScript.Shell
        New-ChinesePostmanShortcut -Arguments @($args) -Project (Split-Path -Parent $PSScriptRoot) -Desktop $desktop -Shell $shell
        exit 0
    } catch {
        [Console]::Error.WriteLine('Shortcut error: ' + $_.Exception.Message)
        exit 1
    }
}
