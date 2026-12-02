# The dashboard's CLEAN window: lists what holds this PC's memory, and frees
# the memory the programs you pick hold but are not using (their working set
# is trimmed; Windows hands it back to them when they need it again). Nothing
# is closed or ended. Opened in its own window by the CLEAN tab.

$ErrorActionPreference = 'SilentlyContinue'
$Host.UI.RawUI.WindowTitle = 'Clean memory'

Add-Type -Namespace Dashboard -Name Psapi -MemberDefinition @'
[DllImport("psapi.dll")]
public static extern bool EmptyWorkingSet(System.IntPtr process);
'@

function Get-Used {
    $os = Get-CimInstance Win32_OperatingSystem
    $total = [double]$os.TotalVisibleMemorySize
    $free = [double]$os.FreePhysicalMemory
    [pscustomobject]@{ Percent = (($total - $free) / $total) * 100; UsedMB = ($total - $free) / 1024; TotalMB = $total / 1024 }
}

# The programs of this sign-in, largest first, each name once with all its processes.
function Get-Holders {
    $session = (Get-Process -Id $PID).SessionId
    Get-Process | Where-Object { $_.SessionId -eq $session -and $_.Id -ne $PID } |
        Group-Object ProcessName |
        ForEach-Object {
            [pscustomobject]@{
                Name = $_.Name
                MB = ($_.Group | Measure-Object WorkingSet64 -Sum).Sum / 1MB
                Count = $_.Count
                Ids = @($_.Group | ForEach-Object { $_.Id })
            }
        } |
        Sort-Object MB -Descending | Select-Object -First 15
}

function Show-Bar([double]$percent) {
    $cells = 30
    $filled = [int][math]::Round($percent / 100 * $cells)
    $color = if ($percent -gt 80) { 'Red' } elseif ($percent -ge 50) { 'Yellow' } else { 'Green' }
    Write-Host '  [' -NoNewline
    Write-Host ('#' * $filled) -NoNewline -ForegroundColor $color
    Write-Host ('.' * ($cells - $filled)) -NoNewline -ForegroundColor DarkGray
    Write-Host ('] {0:N0}%' -f $percent)
}

function Show-List($holders) {
    Clear-Host
    $used = Get-Used
    Write-Host ''
    Write-Host '  CLEAN MEMORY' -ForegroundColor Cyan
    Write-Host ('  This PC: {0:N1} GB of {1:N1} GB in use' -f ($used.UsedMB / 1024), ($used.TotalMB / 1024))
    Show-Bar $used.Percent
    Write-Host ''
    Write-Host '   No  Program                         Memory   Processes' -ForegroundColor DarkGray
    $n = 0
    foreach ($one in $holders) {
        $n++
        $size = if ($one.MB -ge 1024) { '{0:N1} GB' -f ($one.MB / 1024) } else { '{0:N0} MB' -f $one.MB }
        Write-Host ('  {0,3}  {1,-30} {2,8}   {3,5}' -f $n, $one.Name, $size, $one.Count)
    }
    Write-Host ''
    Write-Host '  Freeing trims what a program holds but is not using. Nothing is closed.' -ForegroundColor DarkGray
    Write-Host '  A program may take some back when you use it again.' -ForegroundColor DarkGray
    Write-Host ''
}

function Free-Memory($picked) {
    $before = Get-Used
    $done = 0
    $refused = 0
    foreach ($one in $picked) {
        foreach ($id in $one.Ids) {
            $process = Get-Process -Id $id
            if ($null -eq $process) { continue }
            try {
                if ([Dashboard.Psapi]::EmptyWorkingSet($process.Handle)) { $done++ } else { $refused++ }
            } catch { $refused++ }
        }
    }
    Start-Sleep -Milliseconds 800
    $after = Get-Used
    $freed = $before.UsedMB - $after.UsedMB
    Write-Host ''
    if ($freed -gt 0) {
        Write-Host ('  Freed about {0:N0} MB. In use: {1:N0}% -> {2:N0}%' -f $freed, $before.Percent, $after.Percent) -ForegroundColor Green
    } else {
        Write-Host ('  Nothing much to free. In use: {0:N0}% -> {1:N0}%' -f $before.Percent, $after.Percent) -ForegroundColor Yellow
    }
    if ($refused -gt 0) {
        Write-Host ('  {0} processes refused (they belong to Windows or need administrator rights).' -f $refused) -ForegroundColor DarkGray
    }
    Write-Host ''
    Write-Host '  Press any key to see the list again.' -ForegroundColor DarkGray
    [void][Console]::ReadKey($true)
}

while ($true) {
    $holders = @(Get-Holders)
    Show-List $holders
    Write-Host '  Numbers to free (e.g. 1 3), A = all listed, R = refresh, Q = close' -ForegroundColor Cyan
    $answer = Read-Host '  >'
    if ($null -eq $answer) { break }
    $answer = $answer.Trim().ToUpper()
    if ($answer -eq 'Q' -or $answer -eq '') { if ($answer -eq 'Q') { break } else { continue } }
    if ($answer -eq 'R') { continue }
    if ($answer -eq 'A') { Free-Memory $holders; continue }
    $picked = @()
    foreach ($word in ($answer -split '[\s,]+')) {
        $number = 0
        if ([int]::TryParse($word, [ref]$number) -and $number -ge 1 -and $number -le $holders.Count) {
            $picked += $holders[$number - 1]
        }
    }
    if ($picked.Count -eq 0) {
        Write-Host '  No number from the list. Press any key.' -ForegroundColor Yellow
        [void][Console]::ReadKey($true)
        continue
    }
    Free-Memory $picked
}
