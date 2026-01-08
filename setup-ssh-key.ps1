# Setup SSH Key Authentication (Run Once)
# After this, you won't need to enter passwords for SSH connections

Write-Host "=== SSH Key Setup for Passwordless Access ===" -ForegroundColor Cyan
Write-Host ""

$sshDir = "$env:USERPROFILE\.ssh"
$keyPath = "$sshDir\id_rsa_bni_server"

# Check if key already exists
if (Test-Path "$keyPath") {
    Write-Host "SSH key already exists at: $keyPath" -ForegroundColor Yellow
    $response = Read-Host "Do you want to use the existing key? (Y/n)"
    if ($response -eq 'n' -or $response -eq 'N') {
        Write-Host "Please delete the existing key first: $keyPath" -ForegroundColor Red
        exit
    }
} else {
    Write-Host "Generating new SSH key..." -ForegroundColor Yellow
    ssh-keygen -t rsa -b 4096 -f $keyPath -N '""' -C "bni-server-access"
    Write-Host "✓ SSH key generated" -ForegroundColor Green
}

Write-Host ""
Write-Host "Copying public key to server..." -ForegroundColor Yellow
Write-Host "(You'll need to enter your SSH password ONE TIME)" -ForegroundColor Cyan
Write-Host ""

# Copy public key to server
type "$keyPath.pub" | ssh administrator@192.168.2.25 "mkdir -p ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 700 ~/.ssh && chmod 600 ~/.ssh/authorized_keys"

if ($LASTEXITCODE -eq 0) {
    Write-Host ""
    Write-Host "✓ SSH key copied successfully" -ForegroundColor Green
    Write-Host ""
    Write-Host "Testing passwordless connection..." -ForegroundColor Yellow
    ssh -i $keyPath administrator@192.168.2.25 "echo Connection successful"

    if ($LASTEXITCODE -eq 0) {
        Write-Host ""
        Write-Host "=== Setup Complete ===" -ForegroundColor Green
        Write-Host ""
        Write-Host "SSH key authentication is now configured." -ForegroundColor White
        Write-Host "Future SSH connections will not require a password." -ForegroundColor White
        Write-Host ""
        Write-Host "To use this key automatically, add to your SSH config:" -ForegroundColor Yellow
        Write-Host ""
        Write-Host "File: $sshDir\config" -ForegroundColor Cyan
        Write-Host "Add these lines:" -ForegroundColor Cyan
        Write-Host ""
        Write-Host "Host 192.168.2.25" -ForegroundColor White
        Write-Host "    IdentityFile $keyPath" -ForegroundColor White
        Write-Host "    User administrator" -ForegroundColor White
        Write-Host ""

        # Auto-create SSH config
        $sshConfig = "$sshDir\config"
        $configEntry = @"

# BNI Server
Host 192.168.2.25
    IdentityFile $keyPath
    User administrator
    ServerAliveInterval 60
"@

        if (Test-Path $sshConfig) {
            $existingConfig = Get-Content $sshConfig -Raw
            if ($existingConfig -notmatch "192.168.2.25") {
                Add-Content -Path $sshConfig -Value $configEntry
                Write-Host "✓ SSH config updated automatically" -ForegroundColor Green
            }
        } else {
            Set-Content -Path $sshConfig -Value $configEntry
            Write-Host "✓ SSH config created automatically" -ForegroundColor Green
        }

        Write-Host ""
        Write-Host "Now run: .\auto-fix-and-test.ps1" -ForegroundColor Cyan
    }
} else {
    Write-Host ""
    Write-Host "✗ Failed to copy SSH key" -ForegroundColor Red
    Write-Host "Please check your SSH password and try again" -ForegroundColor Yellow
}
