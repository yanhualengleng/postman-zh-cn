# Isolated mock test: no COM object, desktop shortcut, install or application launch.
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
. (Join-Path $PSScriptRoot 'create-shortcut.ps1')
$project = Split-Path -Parent $PSScriptRoot
$temporary = Join-Path ([IO.Path]::GetTempPath()) ('postman-shortcut-test-' + [Guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $temporary | Out-Null
$state = @{ Saves = 0; Existing = $false; Description = '' }
$mock = [pscustomobject]@{ State = $state }
$mock | Add-Member ScriptMethod CreateShortcut {
    param($Path)
    $link = [pscustomobject]@{
        TargetPath = ''; Arguments = ''; WorkingDirectory = ''; Description = $this.State.Description
        WindowStyle = 0; IconLocation = ''; State = $this.State
    }
    $link | Add-Member ScriptMethod Save {
        $this.State.Saves++
        $this.State.Description = $this.Description
        $this.State.Last = $this
    }
    return $link
}
function Assert-True($Value, [string] $Message) {
    if (-not $Value) { throw ('Assertion failed: ' + $Message) }
}
New-ChinesePostmanShortcut -Arguments @() -Project $project -Desktop $temporary -Shell $mock
Assert-True ($state.Saves -eq 1) 'first generation saves once'
Assert-True ($state.Last.Arguments.Contains('launch-shortcut')) 'shortcut uses visible failure launcher'
Assert-True (-not $state.Last.Arguments.Contains('--path')) 'default shortcut keeps latest discovery dynamic'
Assert-True ($state.Last.TargetPath -eq (Join-Path $PSHOME 'powershell.exe')) 'target is PowerShell, not official launcher'

# A plain temporary placeholder exercises the existing-link branch. Save is mocked.
$name = 'Postman ' + [char]0x4e2d + [char]0x6587 + '.lnk'
[IO.File]::WriteAllText((Join-Path $temporary $name), 'mock placeholder, not a Windows shortcut')
$installRoot = Join-Path $temporary 'Postman with spaces'
New-ChinesePostmanShortcut -Arguments @('--path', $installRoot) -Project $project -Desktop $temporary -Shell $mock
Assert-True ($state.Saves -eq 2) 'managed shortcut can be regenerated'
Assert-True ($state.Last.Arguments.Contains('--path "' + $installRoot + '"')) 'custom root is quoted'
$state.Description = 'unrelated shortcut'
$rejected = $false
try { New-ChinesePostmanShortcut -Arguments @() -Project $project -Desktop $temporary -Shell $mock }
catch { $rejected = $_.Exception.Message.Contains('not overwritten') }
Assert-True $rejected 'unrelated same-name shortcut is refused'
Assert-True ($state.Saves -eq 2) 'collision does not save'
Assert-True (-not (Test-Path -LiteralPath (Join-Path $temporary 'Postman.lnk'))) 'official shortcut untouched'
Write-Host 'PASS shortcut first generation, regeneration, quoting, collision and official shortcut isolation'
Write-Host ('Mock fixtures retained at: ' + $temporary)
