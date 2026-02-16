# Agent Change Tracker - Quick Start Guide

## 🚀 Getting Started

### Installation

1. **Open this folder in VS Code**
2. **Press F5** to launch the extension in a new Extension Development Host window

### How It Works

The extension consists of several key components:

## 📦 Components

### 1. Change Tracker (`changeTracker.ts`)
- Monitors all file system changes in your workspace
- Captures file snapshots before modifications
- Generates detailed diffs using the `diff` library
- Automatically commits changes with context

### 2. Storage Manager (`storage.ts`)
- Uses VS Code's built-in storage API
- Stores up to 1000 change records
- Handles large diffs by saving to file system
- Supports export to JSON/CSV/Markdown

### 3. Chat Participant Integration (`extension.ts`)
- Registers a custom chat participant: `@agentChangeTracker`
- Intercepts agent interactions
- Captures user prompts and conversation context
- Snapshots files before agent modifications

### 4. Tree View (`treeView.ts`)
- Shows change history in the sidebar
- Expandable items showing files per change
- Click to view details or diffs

## 🎯 Usage Scenarios

### Scenario 1: Tracking Copilot Edits

```
1. Open a file
2. Ask Copilot to make changes: "Refactor this function"
3. Extension automatically captures:
   - Your prompt
   - Files changed
   - Before/after diffs
   - Line counts
4. View in sidebar or command palette
```

### Scenario 2: Manual Review

```
1. Open Command Palette (Ctrl+Shift+P)
2. Run: "Agent Changes: View History"
3. Select any change to see:
   - Full context
   - All files modified
   - Side-by-side diffs
```

### Scenario 3: Export for Documentation

```
1. Run: "Agent Changes: Export History"
2. Choose format: JSON, CSV, or Markdown
3. Save to file for:
   - Team reviews
   - Audit trails
   - Documentation
```

## 🔧 Key Features Implemented

### ✅ Automatic Tracking
- File creation detection
- File modification with diffs
- File deletion tracking
- Rename operations

### ✅ Context Preservation
- User prompts captured
- Conversation context stored
- Session IDs for grouping
- Git branch information

### ✅ Rich Metadata
- Timestamps
- Agent names
- File paths (relative to workspace)
- Lines added/removed
- Action types (create/modify/delete/refactor)

### ✅ Smart Summaries
- Auto-generated change descriptions
- File count statistics
- Action type categorization

### ✅ VS Code Integration
- Activity bar view
- Tree view with icons
- Diff viewer
- Quick pick menus
- Markdown preview for details

## 📁 Storage Locations

### Workspace State
- Lives in VS Code's workspace storage
- Cleared when workspace is deleted
- Use for project-specific tracking

### Global State  
- Persists across all workspaces
- Survives VS Code restarts
- Use for cross-project history

### File System (Large Diffs)
```
<storage-uri>/
  └── diffs/
      └── <change-id>/
          └── <base64-filename>.diff
```

## 🎨 Architecture

```
┌─────────────────────────────────────────┐
│  User interacts with Copilot/Agent     │
└────────────────┬────────────────────────┘
                 │
                 ▼
┌─────────────────────────────────────────┐
│  Chat Participant captures context      │
│  - User prompt                          │
│  - Session ID                           │
└────────────────┬────────────────────────┘
                 │
                 ▼
┌─────────────────────────────────────────┐
│  File System Watcher detects changes    │
│  - onCreate, onChange, onDelete         │
└────────────────┬────────────────────────┘
                 │
                 ▼
┌─────────────────────────────────────────┐
│  Change Tracker processes changes       │
│  - Computes diffs                       │
│  - Generates summaries                  │
│  - Collects metadata                    │
└────────────────┬────────────────────────┘
                 │
                 ▼
┌─────────────────────────────────────────┐
│  Storage Manager persists data          │
│  - VS Code storage API                  │
│  - File system for large diffs          │
└────────────────┬────────────────────────┘
                 │
                 ▼
┌─────────────────────────────────────────┐
│  Tree View displays history             │
│  - Clickable items                      │
│  - Diff viewer integration              │
└─────────────────────────────────────────┘
```

## 🔌 GitHub Copilot SDK Integration

The extension uses the **VS Code Chat API** which is part of the GitHub Copilot SDK:

```typescript
vscode.chat.createChatParticipant(
  'agentChangeTracker.tracker',
  handler
)
```

This allows us to:
- Intercept chat requests
- Capture user prompts
- Monitor agent responses
- Track file modifications made by agents

## 🚧 Future Enhancements

### Planned Features
- [ ] GitHub MCP integration for backup
- [ ] Timeline visualization UI
- [ ] Search and filter by keywords
- [ ] Rollback/undo capabilities
- [ ] Diff annotations with AI reasoning
- [ ] Team collaboration features
- [ ] Webhooks for external integrations
- [ ] Custom event triggers

## 🐛 Troubleshooting

### No changes tracked?
- Check Output panel: "Agent Change Tracker"
- Ensure files are in workspace folder
- Verify file system permissions

### Large memory usage?
- Extension automatically stores large diffs to file system
- Max 1000 records kept in memory
- Older records are trimmed automatically

### Chat participant not working?
- Ensure GitHub Copilot is installed
- Check VS Code version (need 1.85.0+)
- Look for errors in Developer Tools (Help > Toggle Developer Tools)

## 📝 Development Notes

### Adding New Features

1. **New storage fields**: Update `types.ts` interfaces
2. **New tracking logic**: Modify `changeTracker.ts`
3. **New commands**: Register in `extension.ts`
4. **New UI**: Update `treeView.ts` or create new views

### Testing

```bash
# Compile in watch mode
npm run watch

# Press F5 to test
# Make changes in the test window
# Check sidebar and output panel
```

## 🎓 Learning Resources

- [VS Code Extension API](https://code.visualstudio.com/api)
- [Chat Participant API](https://code.visualstudio.com/api/extension-guides/chat)
- [File System API](https://code.visualstudio.com/api/references/vscode-api#FileSystem)
- [Storage API](https://code.visualstudio.com/api/references/vscode-api#Memento)

---

**Ready to track your agent changes!** 🎉
