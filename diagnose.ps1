Write-Host "=== Agent Change Tracker - Extension Diagnostic ===" -ForegroundColor Cyan
Write-Host ""

# 1. Check Node version
Write-Host "[1] Node.js version:" -ForegroundColor Yellow
node --version
if ($LASTEXITCODE -eq 0) {
    Write-Host "    ✓ Node.js installed" -ForegroundColor Green
} else {
    Write-Host "    ✗ Node.js not found" -ForegroundColor Red
}

# 2. Check compilation
Write-Host "`n[2] TypeScript compilation:" -ForegroundColor Yellow
npm run compile 2>&1 | Out-Null
if ($LASTEXITCODE -eq 0) {
    Write-Host "    ✓ Compilation successful" -ForegroundColor Green
} else {
    Write-Host "    ✗ Compilation failed" -ForegroundColor Red
    Write-Host "    Run: npm run compile" -ForegroundColor Yellow
}

# 3. Check dist folder
Write-Host "`n[3] Compiled files:" -ForegroundColor Yellow
if (Test-Path ".\dist\extension.js") {
    $size = (Get-Item ".\dist\extension.js").Length / 1KB
    Write-Host "    ✓ extension.js exists ($([math]::Round($size, 2)) KB)" -ForegroundColor Green
} else {
    Write-Host "    ✗ extension.js missing" -ForegroundColor Red
}

# 4. Check dependencies
Write-Host "`n[4] Dependencies:" -ForegroundColor Yellow
if (Test-Path ".\node_modules") {
    $count = (Get-ChildItem ".\node_modules" -Directory).Count
    Write-Host "    ✓ $count packages installed" -ForegroundColor Green
    
    # Check critical packages
    $critical = @("vscode", "diff", "@vscode/prompt-tsx")
    foreach ($pkg in $critical) {
        $pkgPath = ".\node_modules\$pkg"
        if (Test-Path $pkgPath) {
            Write-Host "      ✓ $pkg" -ForegroundColor Green
        } else {
            Write-Host "      ✗ $pkg missing" -ForegroundColor Red
        }
    }
} else {
    Write-Host "    ✗ node_modules missing" -ForegroundColor Red
    Write-Host "    Run: npm install" -ForegroundColor Yellow
}

# 5. Check package.json configuration
Write-Host "`n[5] Package.json configuration:" -ForegroundColor Yellow
$pkg = Get-Content ".\package.json" | ConvertFrom-Json

Write-Host "    Main entry: $($pkg.main)"
if ($pkg.main -eq "./dist/extension.js") {
    Write-Host "    ✓ Correct entry point" -ForegroundColor Green
} else {
    Write-Host "    ✗ Wrong entry point" -ForegroundColor Red
}

Write-Host "    Activation: $($pkg.activationEvents[0])"
if ($pkg.activationEvents[0] -eq "onStartupFinished") {
    Write-Host "    ✓ Correct activation event" -ForegroundColor Green
} else {
    Write-Host "    ⚠ Unusual activation event" -ForegroundColor Yellow
}

# 6. Check extension dependencies
Write-Host "`n[6] Extension dependencies:" -ForegroundColor Yellow
$copilotInstalled = code --list-extensions 2>$null | Select-String "github.copilot"
$copilotChatInstalled = code --list-extensions 2>$null | Select-String "github.copilot-chat"

if ($copilotInstalled) {
    Write-Host "    ✓ github.copilot installed" -ForegroundColor Green
} else {
    Write-Host "    ⚠ github.copilot NOT installed (required for AI features)" -ForegroundColor Yellow
    Write-Host "      Install: code --install-extension github.copilot" -ForegroundColor Gray
}

if ($copilotChatInstalled) {
    Write-Host "    ✓ github.copilot-chat installed" -ForegroundColor Green
} else {
    Write-Host "    ⚠ github.copilot-chat NOT installed (required for AI features)" -ForegroundColor Yellow
    Write-Host "      Install: code --install-extension github.copilot-chat" -ForegroundColor Gray
}

# 7. Check launch configuration
Write-Host "`n[7] Launch configuration:" -ForegroundColor Yellow
if (Test-Path ".\.vscode\launch.json") {
    $launch = Get-Content ".\.vscode\launch.json" | ConvertFrom-Json
    $config = $launch.configurations[0]
    Write-Host "    ✓ launch.json exists" -ForegroundColor Green
    Write-Host "    Type: $($config.type)"
    Write-Host "    Out: $($config.outFiles[0])"
} else {
    Write-Host "    ✗ launch.json missing" -ForegroundColor Red
}

# 8. Summary
Write-Host "`n=== Summary ===" -ForegroundColor Cyan
Write-Host ""
Write-Host "To debug the extension:" -ForegroundColor White
Write-Host "1. Press F5 in VS Code" -ForegroundColor Gray
Write-Host "2. A new 'Extension Development Host' window will open" -ForegroundColor Gray
Write-Host "3. Go to View → Output → Select 'Agent Change Tracker'" -ForegroundColor Gray
Write-Host "4. Check for errors in the output" -ForegroundColor Gray
Write-Host ""
Write-Host "Expected output when working:" -ForegroundColor White
Write-Host "  Agent Change Tracker extension activated" -ForegroundColor Gray
Write-Host "  ✓ Copilot model initialized: gpt-4o" -ForegroundColor Gray
Write-Host "  ✓ GitHub Copilot SDK integration active" -ForegroundColor Gray
Write-Host "  All components initialized successfully" -ForegroundColor Gray
Write-Host ""
Write-Host "Test the extension:" -ForegroundColor White
Write-Host "1. Create a test file: echo 'test' > test.txt" -ForegroundColor Gray
Write-Host "2. Wait 2 seconds" -ForegroundColor Gray
Write-Host "3. Check 'AGENT CHANGES' in sidebar" -ForegroundColor Gray
Write-Host ""
Write-Host "=== End Diagnostic ===" -ForegroundColor Cyan
