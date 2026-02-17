# Troubleshooting Guide - Extension Not Launching

## Quick Fixes

### 1. **Check GitHub Copilot Dependencies**
The extension requires GitHub Copilot to be installed:

```bash
# Check if Copilot extensions are installed
code --list-extensions | findstr copilot
```

Expected output:
```
github.copilot
github.copilot-chat
```

**If missing:**
- Install GitHub Copilot: `code --install-extension github.copilot`
- Install GitHub Copilot Chat: `code --install-extension github.copilot-chat`

### 2. **Rebuild the Extension**

```bash
# Clean and rebuild
Remove-Item -Recurse -Force .\dist
npm run compile
```

### 3. **Debug Launch Steps**

1. Open VS Code in this workspace
2. Press `F5` to launch Extension Development Host
3. Check these locations for errors:

   **a) Output Channel:**
   - View → Output
   - Select "Agent Change Tracker" from dropdown
   - Look for error messages

   **b) Debug Console:**
   - View → Debug Console
   - Check for activation errors

   **c) Extension Host Log:**
   - Help → Toggle Developer Tools
   - Check Console tab for errors

### 4. **Common Issues**

#### Issue: "Extension 'github.copilot' not found"
**Fix:** The extension will run but with reduced functionality. You'll see:
```
⚠ GitHub Copilot not available - using fallback mode
```
This is OK for testing basic functionality.

#### Issue: "Cannot find module 'diff'"
**Fix:** Reinstall dependencies
```bash
npm install
npm run compile
```

#### Issue: Extension activates but tree view is empty
**Fix:** Make a file change to trigger tracking:
```bash
# Create a test file
echo "test" > test-file.txt
# Wait 2 seconds, check tree view
```

#### Issue: "Activation failed"
**Fix:** Check extension.ts activate() function:
```bash
# Look for syntax errors
npm run compile 2>&1 | Select-String "error"
```

### 5. **Manual Activation Test**

If F5 doesn't work, try manual testing:

```powershell
# Build VSIX package
npm install -g vsce
vsce package

# Install locally
code --install-extension agent-change-tracker-0.1.0.vsix

# Reload VS Code
# Check: Help → About → Installed Extensions
```

### 6. **Verify Extension Activation**

After pressing F5, in the Extension Development Host window:

1. Open Command Palette (`Ctrl+Shift+P`)
2. Type: "Agent Changes: View History"
3. If command appears → Extension activated ✓
4. If not → Check logs

### 7. **Check Activation Event**

The extension activates on startup. To verify:

```json
// In package.json
"activationEvents": [
  "onStartupFinished"  // Should activate automatically
]
```

### 8. **Enable Verbose Logging**

Add to Extension Development Host settings:

```json
{
  "extensions.autoUpdate": false,
  "extensions.autoCheckUpdates": false,
  "developer.mode": true
}
```

## Still Not Working?

Run this diagnostic:

```powershell
# Check all prerequisites
Write-Host "=== Extension Diagnostic ===" -ForegroundColor Cyan

# 1. Check Node version
Write-Host "`n[1] Node.js version:" -ForegroundColor Yellow
node --version

# 2. Check TypeScript compilation
Write-Host "`n[2] TypeScript compilation:" -ForegroundColor Yellow
npm run compile
if ($LASTEXITCODE -eq 0) {
    Write-Host "✓ Compilation successful" -ForegroundColor Green
} else {
    Write-Host "✗ Compilation failed" -ForegroundColor Red
}

# 3. Check dist folder
Write-Host "`n[3] Compiled files:" -ForegroundColor Yellow
if (Test-Path ".\dist\extension.js") {
    Write-Host "✓ extension.js exists" -ForegroundColor Green
    $size = (Get-Item ".\dist\extension.js").Length / 1KB
    Write-Host "  Size: $([math]::Round($size, 2)) KB"
} else {
    Write-Host "✗ extension.js missing" -ForegroundColor Red
}

# 4. Check dependencies
Write-Host "`n[4] Node modules:" -ForegroundColor Yellow
if (Test-Path ".\node_modules") {
    $count = (Get-ChildItem ".\node_modules" -Directory).Count
    Write-Host "✓ $count packages installed" -ForegroundColor Green
} else {
    Write-Host "✗ node_modules missing - run 'npm install'" -ForegroundColor Red
}

# 5. Check package.json main entry
Write-Host "`n[5] Package.json main entry:" -ForegroundColor Yellow
$pkg = Get-Content ".\package.json" | ConvertFrom-Json
Write-Host "  Main: $($pkg.main)"
if ($pkg.main -eq "./dist/extension.js") {
    Write-Host "✓ Correct path" -ForegroundColor Green
} else {
    Write-Host "✗ Wrong path" -ForegroundColor Red
}

Write-Host "`n=== End Diagnostic ===" -ForegroundColor Cyan
```

## Expected Behavior

When working correctly, you should see:

1. **Extension Development Host window opens**
2. **Output Channel shows:**
   ```
   Agent Change Tracker extension activated
   ✓ Copilot model initialized: gpt-4o
   ✓ GitHub Copilot SDK integration active
   All components initialized successfully
   ```
3. **Sidebar shows "AGENT CHANGES" panel**
4. **Making file changes triggers tracking after 2 seconds**

## Next Steps

If none of the above fixes work, provide:

1. Output from "Agent Change Tracker" output channel
2. Any errors from Debug Console
3. Result of the diagnostic script above
4. VS Code version: `code --version`
