# Simulate browser login from Windows host
$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession

# Step 1: Get CSRF token (browser fetches this first)
$csrfResp = Invoke-WebRequest -Uri "http://localhost:3000/api/auth/csrf" -WebSession $session -UseBasicParsing
$csrf = $csrfResp.Content | ConvertFrom-Json
$csrfToken = $csrf.csrfToken
Write-Host "CSRF token: $($csrfToken.Substring(0,16))..."
Write-Host "Cookies after CSRF:"
$session.Cookies.GetAllCookies() | ForEach-Object { Write-Host "  $($_.Name) = $($_.Value.Substring(0,[Math]::Min(30,$_.Value.Length)))..." }

# Step 2: POST credentials (with X-Auth-Return-Redirect: 1 like next-auth/react does)
$body = "email=admin%40bni-tlr.com&password=Admin123%21&csrfToken=$csrfToken&callbackUrl=http%3A%2F%2Flocalhost%3A3000%2Ftraffic-lights"

try {
    $loginResp = Invoke-WebRequest -Uri "http://localhost:3000/api/auth/callback/credentials" `
        -Method POST `
        -Body $body `
        -ContentType "application/x-www-form-urlencoded" `
        -WebSession $session `
        -UseBasicParsing `
        -MaximumRedirection 0 `
        -Headers @{ "X-Auth-Return-Redirect" = "1" } `
        -ErrorAction SilentlyContinue
    Write-Host "`nLogin response status: $($loginResp.StatusCode)"
    Write-Host "Login response body: $($loginResp.Content)"
} catch {
    $resp = $_.Exception.Response
    Write-Host "`nLogin response status: $($resp.StatusCode.value__)"
    $reader = New-Object System.IO.StreamReader($resp.GetResponseStream())
    Write-Host "Login response body: $($reader.ReadToEnd())"
}

Write-Host "`nCookies after login:"
$session.Cookies.GetAllCookies() | ForEach-Object { Write-Host "  $($_.Name) = $($_.Value.Substring(0,[Math]::Min(40,$_.Value.Length)))..." }
