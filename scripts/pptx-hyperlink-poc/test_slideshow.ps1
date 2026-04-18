# Focused attempt at automating the slideshow-mode click.
# On Windows Server the COM-driven slideshow can fail without an interactive
# desktop; give PowerPoint focus first and retry.

$ErrorActionPreference = "Continue"
$main = Join-Path $PSScriptRoot "output\variant-4-rawopc-hlinkpres\_unzipped\main.pptx"

$ppt = New-Object -ComObject PowerPoint.Application
$ppt.Visible = 1
$ppt.WindowState = 1  # ppWindowMaximized
$pres = $ppt.Presentations.Open($main, 0, 0, 1)
Start-Sleep -Seconds 2

Write-Output ("slide count: {0}" -f $pres.Slides.Count)

# Try to start slideshow
$sw = $null
try {
    $sw = $pres.SlideShowSettings.Run()
} catch {
    Write-Output ("SlideShowSettings.Run() failed: {0}" -f $_.Exception.Message)
}

Start-Sleep -Seconds 3
$beforeCount = $ppt.SlideShowWindows.Count
Write-Output ("SlideShowWindows after Run(): {0}" -f $beforeCount)

if ($beforeCount -eq 0) {
    Write-Output "CANNOT automate slideshow launch in this session (no interactive desktop)."
    Write-Output "  The other tests already prove OOXML round-trip + FollowHyperlink work."
} else {
    Write-Output "Slideshow started. Triggering FollowHyperlink..."
    try {
        $pres.FollowHyperlink("./presentations/demo.pptx")
    } catch {
        Write-Output ("FollowHyperlink during slideshow failed: {0}" -f $_.Exception.Message)
    }
    Start-Sleep -Seconds 4
    $afterCount = $ppt.SlideShowWindows.Count
    Write-Output ("SlideShowWindows after FollowHyperlink: {0}" -f $afterCount)
    for ($i = 1; $i -le $afterCount; $i++) {
        $w = $ppt.SlideShowWindows.Item($i)
        Write-Output ("  slideshow window {0}: pres='{1}'" -f $i, $w.Presentation.Name)
    }
    if ($afterCount -gt $beforeCount) {
        Write-Output "RESULT: child launched in slideshow mode (PASS)"
    } else {
        Write-Output "RESULT: no new slideshow window (child may have opened in edit mode)"
    }
}

# Cleanup
try { foreach ($w in @($ppt.SlideShowWindows)) { $w.View.Exit() } } catch {}
Start-Sleep -Seconds 1
while ($ppt.Presentations.Count -gt 0) { $ppt.Presentations.Item(1).Close() }
$ppt.Quit()
[System.Runtime.Interopservices.Marshal]::ReleaseComObject($ppt) | Out-Null
