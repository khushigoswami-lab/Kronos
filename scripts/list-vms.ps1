$vms = Get-VM
foreach ($v in $vms) {
    Write-Host "$($v.Name) | $($v.State)"
}
