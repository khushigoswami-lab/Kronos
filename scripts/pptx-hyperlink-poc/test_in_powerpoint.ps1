# Automated PowerPoint test for external-pptx hyperlink POC.
# Tests whether Office preserves the relative external hyperlink on save,
# and whether FollowHyperlink resolves the sibling deck correctly.

$ErrorActionPreference = "Stop"
$bundle = Join-Path $PSScriptRoot "output\variant-4-rawopc-hlinkpres\_unzipped"
$mainPptx = Join-Path $bundle "main.pptx"
$resavedPptx = Join-Path $bundle "main_resaved.pptx"

if (-not (Test-Path $mainPptx)) { throw ("missing {0}: run generate.py first" -f $mainPptx) }

Write-Output "=== Test 1: open + save round-trip ==="

$ppt = New-Object -ComObject PowerPoint.Application
try {
    $pres = $ppt.Presentations.Open($mainPptx, $false, $false, $false)
    Write-Output ("  opened: {0}  slides={1}" -f $pres.Name, $pres.Slides.Count)

    if (Test-Path $resavedPptx) { Remove-Item $resavedPptx -Force }
    $pres.SaveAs($resavedPptx)
    Write-Output ("  saved as: {0}" -f $resavedPptx)
    $pres.Close()
} finally {
    $ppt.Quit()
    [System.Runtime.Interopservices.Marshal]::ReleaseComObject($ppt) | Out-Null
}

Write-Output ""
Write-Output "=== Test 2: inspect re-saved rels ==="

Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead($resavedPptx)
try {
    $relEntries = $zip.Entries | Where-Object { $_.FullName -like "ppt/slides/_rels/*.xml.rels" }
    foreach ($entry in $relEntries) {
        $reader = New-Object System.IO.StreamReader($entry.Open())
        try {
            $xml = [xml]$reader.ReadToEnd()
            $hlinks = $xml.Relationships.Relationship | Where-Object { $_.Type -match "hyperlink" }
            if ($hlinks) {
                Write-Output ("  {0}:" -f $entry.FullName)
                foreach ($h in $hlinks) {
                    Write-Output ("    Id={0}  Target='{1}'  TargetMode={2}" -f $h.Id, $h.Target, $h.TargetMode)
                }
            }
        } finally { $reader.Close() }
    }

    $slide1 = $zip.Entries | Where-Object { $_.FullName -eq "ppt/slides/slide1.xml" } | Select-Object -First 1
    if ($slide1) {
        $reader = New-Object System.IO.StreamReader($slide1.Open())
        try {
            $content = $reader.ReadToEnd()
            $pattern = 'hlinkClick[^/]*action="([^"]+)"'
            if ($content -match $pattern) {
                Write-Output ("  slide1.xml hlinkClick action: '{0}'" -f $Matches[1])
            } elseif ($content -match 'hlinkClick') {
                Write-Output "  slide1.xml has hlinkClick but no action attribute"
            } else {
                Write-Output "  slide1.xml: no hlinkClick found"
            }
        } finally { $reader.Close() }
    }
} finally { $zip.Dispose() }

Write-Output ""
Write-Output "=== Test 3: FollowHyperlink resolves the sibling deck ==="

$ppt = New-Object -ComObject PowerPoint.Application
$ppt.Visible = 1  # msoTrue (MsoTriState)
try {
    $pres = $ppt.Presentations.Open($mainPptx, 0, 0, 1)
    Write-Output ("  main.pptx open in visible app, slides={0}" -f $pres.Slides.Count)

    try {
        $pres.FollowHyperlink("./presentations/demo.pptx")
        Start-Sleep -Seconds 3
        Write-Output "  FollowHyperlink returned without throwing"
        Write-Output ("  Open presentations after follow: {0}" -f $ppt.Presentations.Count)
        foreach ($p in $ppt.Presentations) {
            Write-Output ("    - {0}  path={1}" -f $p.Name, $p.Path)
        }
    } catch {
        Write-Output ("  FollowHyperlink FAILED: {0}" -f $_.Exception.Message)
    }

    while ($ppt.Presentations.Count -gt 0) {
        $ppt.Presentations.Item(1).Close()
    }
} finally {
    $ppt.Quit()
    [System.Runtime.Interopservices.Marshal]::ReleaseComObject($ppt) | Out-Null
}

Write-Output ""
Write-Output "=== Test 4: does clicking the hyperlink during slideshow launch the child in slideshow? ==="

$ppt = New-Object -ComObject PowerPoint.Application
$ppt.Visible = 1
try {
    $pres = $ppt.Presentations.Open($mainPptx, 0, 0, 1)

    # Start the main deck in slideshow mode (use defaults)
    $null = $pres.SlideShowSettings.Run()
    Start-Sleep -Seconds 3

    $before = $ppt.SlideShowWindows.Count
    Write-Output ("  SlideShowWindows before FollowHyperlink: {0}" -f $before)

    try {
        $pres.FollowHyperlink("./presentations/demo.pptx")
    } catch {
        Write-Output ("  FollowHyperlink error: {0}" -f $_.Exception.Message)
    }

    Start-Sleep -Seconds 3
    $after = $ppt.SlideShowWindows.Count
    Write-Output ("  SlideShowWindows after FollowHyperlink:  {0}" -f $after)
    for ($i = 1; $i -le $after; $i++) {
        $w = $ppt.SlideShowWindows.Item($i)
        Write-Output ("    slideshow window {0}: presentation='{1}' slide={2}" -f $i, $w.Presentation.Name, $w.View.CurrentShowPosition)
    }

    if ($after -gt $before) {
        Write-Output "  => child opened in slideshow mode (PASS)"
    } else {
        Write-Output "  => child did NOT open in slideshow mode (FAIL: may have opened in edit mode)"
        Write-Output ("  Open presentations: {0}" -f $ppt.Presentations.Count)
        foreach ($p in $ppt.Presentations) {
            Write-Output ("    - {0}" -f $p.Name)
        }
    }

    # Cleanup
    foreach ($w in @($ppt.SlideShowWindows)) { try { $w.View.Exit() } catch {} }
    Start-Sleep -Seconds 1
    while ($ppt.Presentations.Count -gt 0) {
        $ppt.Presentations.Item(1).Close()
    }
} finally {
    $ppt.Quit()
    [System.Runtime.Interopservices.Marshal]::ReleaseComObject($ppt) | Out-Null
}

Write-Output ""
Write-Output "=== Done ==="
