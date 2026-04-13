# Run this script as Administrator in PowerShell
# It connects to the Hyper-V VM and adds SSH key + dumps the database

$vmName = (Get-VM | Where-Object { $_.State -eq 'Running' } | Select-Object -First 1).Name
Write-Host "Found VM: $vmName"

$sshKey = "ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAACAQC3UWRTn07J7K4yWLF9ygg9v2eHrWakL3m1LQ9O8vn1LIp8GvNJ29UWDhniT2TshtWtwma6rVm/ZcNKe+Cxz32/pueRR9X+exzvnpjrcil6o/JRxx049JGktme7z8U78RKW0mRjkfVn+noMeUCl0cMzCLnGRSa8dlk6ZI/znNziTM1Xo2EEeDRW0knnOGwZATMp5bT0oIVpEipRlobpmtoWwIxjArfEYkkewKUePYsPpPy7u5OPT+g8XXMDMamkH2BtlYKaUEzkaF2cGUGDTqZ40mF8YJMGtpXRxVN5ye7ZppFuhi6a4yGoCGbqEC1eXuco/EL75TzvuHgaTwZWRDhAhGcZnhIx9hA1dQ4g43liUNpC2TtMQR/8GxH4bajYyS5RdwZQttJirp2iBZ9YRJSUzXbfe/0Fg2x5aO+HhW9nHySW5iJM4hxjXhTnpLQVmPWPMieQOVMh7399YZlQJsiqZ2WZPzqCleshwFBuZnbWlzDOsvf0hP6NONAUgg+4FBBlsYYT9tdsEr25p+XjSfZIvSYcJ5iPRk0K2N26GiPbPq+25el84OGxAFL5yH5eCjheiCy7Arl1Y8QkUdERY/qsmuYy7XOqKyHazgGSkeE8kASaO9ml92JhA80d7tHPgKvc4eKRWt9qYr9ngANC1Ry8mxNuCbwUA/xPA80tne0TTQ== bni-kronos"

# Add SSH key to the VM
Write-Host "Adding SSH key to VM..."
Invoke-Command -VMName $vmName -Credential (Get-Credential -UserName bni -Message "Enter VM password for user 'bni'") -ScriptBlock {
    param($key)
    mkdir -p ~/.ssh 2>$null
    echo $key >> ~/.ssh/authorized_keys
    chmod 600 ~/.ssh/authorized_keys
    echo "SSH key added successfully!"
} -ArgumentList $sshKey

Write-Host "Done! Now Claude can connect via SSH."
