# Test Scenario for Agent Change Tracker

## Quick 2-Minute Test

### 1. Launch Extension
- Press **F5** in VS Code
- New window opens (Extension Development Host)

### 2. Create Test Files

In the new window, create these files:

**File: hello.js**
```javascript
function greet() {
  console.log("Hello");
}
```

**File: math.js**
```javascript
function add(a, b) {
  return a + b;
}
```

### 3. Check Sidebar
- Look for "Agent Changes" in the Activity Bar (left side)
- You should see your changes listed!

### 4. Modify a File
Edit **hello.js**:
```javascript
function greet(name) {
  console.log(`Hello, ${name}!`);
}

greet("World");
```

### 5. View the Change
1. In sidebar, expand the latest change
2. Click on "hello.js"
3. See the diff viewer showing before → after

### 6. View Full Details
- Ctrl+Shift+P → "Agent Changes: View History"
- Select the latest change
- See markdown document with:
  - Timestamp
  - Summary (e.g., "modified 1 file(s)")
  - Lines added/removed
  - Full diff

### 7. Export History
- Ctrl+Shift+P → "Agent Changes: Export History"
- Choose "Markdown"
- Save as `my-changes.md`
- Open it to see your complete history

## Expected Output

After these steps, you should see:

✅ **Sidebar View:**
```
AGENT CHANGES
  ├─ 2/16/2026, 10:30 AM - created 2 file(s)
  │  ├─ hello.js - create
  │  └─ math.js - create
  └─ 2/16/2026, 10:31 AM - modified 1 file(s)
     └─ hello.js - modify
```

✅ **Diff View:** Side-by-side comparison of changes

✅ **Details View:** Full markdown report with context

## Troubleshooting

### Not seeing changes?
1. Check Output panel: **View > Output > Agent Change Tracker**
2. Look for "Started tracking changes" message
3. Ensure you're working in a workspace folder (not untitled files)

### Extension not loading?
1. Check for compilation errors in Terminal
2. Run `npm run compile` again
3. Check Problems panel (Ctrl+Shift+M)

### Want to see with Copilot?
1. Ensure GitHub Copilot extension is installed
2. Open a file
3. Use inline chat (Ctrl+I)
4. Ask: "Refactor this function to use arrow syntax"
5. Accept changes
6. Check sidebar for tracked changes

## Key Points

- Changes are tracked **automatically**
- No manual action needed
- Works with **any file changes** (not just Copilot)
- Context is captured when using chat/agents
- History persists across VS Code restarts
- Can store up to 1000 change records

---

**Enjoy tracking your changes!** 🎉
