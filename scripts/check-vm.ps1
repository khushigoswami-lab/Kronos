try {
    $vms = Get-VM
    if ($vms) {
        $vms | Format-Table Name, State -AutoSize
    } else {
        Write-Host "NO_VMS_FOUND"
    }
} catch {
    Write-Host "ERROR: $($_.Exception.Message)"
}
