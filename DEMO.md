# 🎬 Agent Change Tracker — Demo Guide

This guide walks you through a hands-on demonstration of every major feature in the **Agent Change Tracker** VS Code extension. Follow the steps in order for the best experience.

---

## 📋 Table of Contents

1. [Prerequisites](#1-prerequisites)
2. [Launch the Extension](#2-launch-the-extension)
3. [Demo 1 — Basic File Change Tracking](#3-demo-1--basic-file-change-tracking)
4. [Demo 2 — Viewing Change History](#4-demo-2--viewing-change-history)
5. [Demo 3 — Quick Summary & Impact Analysis](#5-demo-3--quick-summary--impact-analysis)
6. [Demo 4 — Rolling Back a Change](#6-demo-4--rolling-back-a-change)
7. [Demo 5 — Exporting History](#7-demo-5--exporting-history)
8. [Demo 6 — Tracking GitHub Copilot Edits](#8-demo-6--tracking-github-copilot-edits)
9. [Expected Output at a Glance](#9-expected-output-at-a-glance)
10. [Tips & Best Practices](#10-tips--best-practices)

---

## 1. Prerequisites

Before starting the demo, make sure you have the following installed:

| Requirement | Minimum Version | Where to Get It |
|---|---|---|
| **VS Code** | 1.85.0 | https://code.visualstudio.com |
| **Node.js** | 18.x | https://nodejs.org |
| **GitHub Copilot** *(optional)* | latest | VS Code Marketplace |
| **GitHub Copilot Chat** *(optional)* | latest | VS Code Marketplace |

> 💡 GitHub Copilot is **optional**. The extension tracks *any* file change — not only Copilot-driven ones. Copilot unlocks AI-powered summaries and predictions.

---

## 2. Launch the Extension

```bash
# 1. Clone the repository (if you haven't already)
git clone https://github.com/AkashAi7/What-Changed.git
cd What-Changed

# 2. Install dependencies
npm install

# 3. Compile the TypeScript source
npm run compile
```

4. Open the folder in VS Code:

   ```bash
   code .
   ```

5. Press **F5** (or go to **Run > Start Debugging**).

   A new **Extension Development Host** window opens. All demos below are performed in **this new window**.

> ✅ You should see a **"Agent Change Tracker activated"** message in the Output panel  
> (**View > Output > Agent Change Tracker**).

---

## 3. Demo 1 — Basic File Change Tracking

This demo shows that the extension automatically records every file change — no extra steps required.

### Step 1 — Create a new file

In the Extension Development Host window, open any workspace folder, then create a new file called `greet.js`:

```javascript
// greet.js
function greet() {
  console.log("Hello!");
}
```

### Step 2 — Observe the sidebar

Click the **Agent Changes** icon in the Activity Bar (left side — looks like a history clock 🕐).

You should see a new entry appear almost immediately:

```
AGENT CHANGES
  └─ Just now — created 1 file(s)
       └─ greet.js  [create]
```

### Step 3 — Modify the file

Update `greet.js` to accept a name parameter:

```javascript
// greet.js
function greet(name) {
  console.log(`Hello, ${name}!`);
}

greet("World");
```

Save the file (`Ctrl+S`). A second entry appears in the sidebar:

```
AGENT CHANGES
  ├─ Just now — created 1 file(s)
  │    └─ greet.js  [create]
  └─ Just now — modified 1 file(s)
       └─ greet.js  [modify]
```

### Step 4 — View the diff

Click **greet.js** inside the *modified* entry. A side-by-side diff opens:

```diff
- function greet() {
-   console.log("Hello!");
+ function greet(name) {
+   console.log(`Hello, ${name}!`);
+ }
+
+ greet("World");
```

---

## 4. Demo 2 — Viewing Change History

There are two ways to browse the full history.

### Method A — Sidebar

1. Click any entry in the **Agent Changes** sidebar.
2. Expand it to see the list of files that changed.
3. Click a file to open the diff viewer.

### Method B — Command Palette

1. Open the Command Palette: `Ctrl+Shift+P`
2. Type `Agent Changes: View History` and press `Enter`.
3. A quick-pick menu lists all recorded changes.
4. Select any entry to open a **Markdown detail report** containing:

```markdown
# Change Details

**Date:** 3/6/2026, 2:00 PM
**Agent:** file-system-watcher
**Summary:** modified 1 file(s)

## Files Changed

| File | Action | Lines Added | Lines Removed |
|------|--------|-------------|---------------|
| greet.js | modify | +4 | -2 |

## Diff — greet.js

\`\`\`diff
- function greet() {
-   console.log("Hello!");
+ function greet(name) {
+   console.log(`Hello, ${name}!`);
+ }
+
+ greet("World");
\`\`\`
```

---

## 5. Demo 3 — Quick Summary & Impact Analysis

The **Quick Summary** gives an instant, human-readable overview of a change, including potential cross-file repercussions.

### How to open Quick Summary

**Option A — Inline button in the sidebar:**

In the Change History tree, hover over any change record. Two inline icon buttons appear:

| Icon | Action |
|---|---|
| 📋 *(list-flat)* | Open **Quick Summary** |
| ⏪ *(debug-reverse-continue)* | **Rollback** this change |

Click the **📋 Quick Summary** button.

**Option B — Command Palette:**

```
Ctrl+Shift+P → Agent Changes: Quick Summary → Select a change
```

### What you see

```markdown
# 📋 Quick Change Summary

**Date:** 3/6/2026, 2:00 PM
**Agent:** GitHub Copilot
**Type:** Modification

---

## ✅ Implemented

*(nothing new in this change)*

## 📝 Modified

- 📝 greet.js  (+4 lines)

## 🗑️ Removed

*(nothing removed)*

---

## 🔮 Repercussions

**Impact Scope:** file

**Cross-File Impact:**
- No dependents detected

**Risks:**
- 🟢 Low risk — single file modified

---

## ⏪ Rollback Capability

✅ **This change can be rolled back**
```

> 💡 When **GitHub Copilot** is connected, the summary is generated by the **GPT-4o** model and includes richer natural-language descriptions like *"Added a name parameter to the greeting function and added a sample invocation."*

---

## 6. Demo 4 — Rolling Back a Change

Rolling back restores all files in a change record to their state **before** that change occurred.

### Step 1 — Open the rollback dialog

In the sidebar, hover over a change and click the **⏪ rollback** button, **or** use:

```
Ctrl+Shift+P → Agent Changes: Rollback Change → Select a change
```

### Step 2 — Review the confirmation dialog

```
Rollback will:

↩️ Revert 1 modified file(s)
   • greet.js → restore previous content

⚠️  RISK: Low — no dependent files detected.

A safety snapshot will be created before rollback.

[Rollback]   [Cancel]
```

### Step 3 — Confirm

Click **Rollback**. The extension:

1. Creates an automatic **safety snapshot** (so you can undo the rollback itself).
2. Writes the previous content back to `greet.js`.
3. Shows a notification:

```
✅ Successfully rolled back 1 file(s)

=== Rollback Summary ===
Reverted: greet.js
```

### Step 4 — Verify

Open `greet.js` — it is back to the original single-line version:

```javascript
function greet() {
  console.log("Hello!");
}
```

> 💡 The rollback itself is recorded as a new change entry, so you can roll it back too!

### Risk levels

| Level | Meaning |
|---|---|
| 🟢 **Low** | Single file, no dependents |
| 🟡 **Medium** | Multiple files, possible newer edits |
| 🔴 **High** | Many files, dependent code detected |

---

## 7. Demo 5 — Exporting History

Export your full change history for documentation, audit trails, or team review.

### Steps

1. Open the Command Palette: `Ctrl+Shift+P`
2. Run: `Agent Changes: Export History`
3. Choose an output format:

| Format | Best for |
|---|---|
| **JSON** | Automated processing / CI pipelines |
| **CSV** | Spreadsheets (Excel, Google Sheets) |
| **Markdown** | Readable reports / PR descriptions |

4. Choose a save location and file name (e.g., `agent-history.md`).
5. Open the saved file to review.

### Example Markdown export

```markdown
# Agent Change History

Generated: 3/6/2026, 2:05 PM

## Change 1 — 3/6/2026, 2:00 PM

**Summary:** created 1 file(s)

| File | Action |
|------|--------|
| greet.js | create |

## Change 2 — 3/6/2026, 2:01 PM

**Summary:** modified 1 file(s)

| File | Action | +Lines | -Lines |
|------|--------|--------|--------|
| greet.js | modify | 4 | 2 |
```

---

## 8. Demo 6 — Tracking GitHub Copilot Edits

When **GitHub Copilot** and **GitHub Copilot Chat** are installed, the extension captures full AI context alongside the file changes.

### Step 1 — Open a file to refactor

Create `math.js`:

```javascript
function add(a, b) { return a + b; }
function subtract(a, b) { return a - b; }
function multiply(a, b) { return a * b; }
```

### Step 2 — Ask Copilot inline

1. Open `math.js`.
2. Press `Ctrl+I` (Inline Chat).
3. Type: `Refactor these functions to use arrow syntax`
4. Accept the suggestion.

### Step 3 — What the extension captures

In the **Agent Changes** sidebar you will now see the change with enriched context:

```
AGENT CHANGES
  └─ Just now — Refactored math utilities to arrow functions
       └─ math.js  [modify]
```

The **Quick Summary** will show an AI-generated description (requires active Copilot subscription):

```markdown
## ✅ Implemented

- 📝 math.js — Converted function declarations to arrow function expressions
              for all three arithmetic utilities.
```

And in the Output panel (**View > Output > Agent Change Tracker**):

```
✓ Copilot context: {"files":["math.js"],"prompt":"Refactor these functions to use arrow syntax"}
✓ AI-generated summary: Converted arithmetic functions to arrow syntax
```

### Step 4 — Use Copilot Chat with `#file` reference

1. Open Copilot Chat sidebar.
2. Type:

   ```
   @workspace #file:math.js Add input validation to all functions
   ```

3. Accept the changes.

The extension automatically detects the `#file:math.js` reference and pre-snapshots the file **before** the agent edits it, ensuring an accurate before/after diff.

---

## 9. Expected Output at a Glance

| Feature | What you see |
|---|---|
| **Sidebar** | Tree of all changes, grouped by timestamp |
| **Diff Viewer** | Side-by-side before/after for every file |
| **Detail View** | Markdown report with timestamp, agent, summary, diff |
| **Quick Summary** | Human-readable overview + impact + rollback risk |
| **Rollback** | Confirmation dialog → files restored → safety snapshot created |
| **Export** | JSON / CSV / Markdown file saved to disk |
| **Copilot context** | AI-generated summary + `#file` references captured |

---

## 10. Tips & Best Practices

### ✅ Do

- **Review Quick Summary** before accepting large Copilot changes — understand impact first.
- **Check rollback risk level** — 🔴 High risk means dependent files may break.
- **Export to Markdown** before major refactors — great for PR descriptions.
- **Use the Output panel** (`View > Output > Agent Change Tracker`) when something looks off.

### ⚠️ Don't

- **Don't rollback without reading the confirmation dialog** — it tells you exactly what will change.
- **Don't ignore 🔴 High-risk warnings** — test your code after rollback.
- **Don't rollback in a production environment** — always work in a development workspace.

### ⌨️ Keyboard Shortcuts

| Shortcut | Action |
|---|---|
| `Ctrl+Shift+P` | Open Command Palette for all Agent Changes commands |
| `F5` | Launch extension in debug mode |
| `Ctrl+I` | Copilot inline chat (trigger tracked edits) |

---

## 🚀 What's Next?

After the demo, explore these upcoming features:

- **Timeline UI** — visual graph of changes over time
- **Search & filter** — find changes by keyword, date, or file
- **Selective rollback** — undo specific files within a change, not the whole change
- **Keyboard shortcuts** — `Ctrl+Alt+S` / `Ctrl+Alt+R` / `Ctrl+Alt+H`

---

**Enjoy tracking every change your AI agent makes!** 🎉
