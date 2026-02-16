# Agent Change Tracker

A VS Code extension that tracks and visualizes changes made by GitHub Copilot agents with full context and history.

## Features

- 📝 **Automatic Change Tracking** - Captures all file modifications made by AI agents
- 🔍 **Context Preservation** - Stores user prompts, agent reasoning, and conversation context
- 📊 **Detailed History** - View timeline of all agent changes with diffs
- 🎯 **Smart Summaries** - Automatic generation of change summaries
- 💾 **Persistent Storage** - Uses VS Code's storage API for reliability
- 📤 **Export Capabilities** - Export history to JSON, CSV, or Markdown
- 🔄 **Diff Viewer** - Visual side-by-side comparison of changes
- 🌳 **Tree View** - Browse change history in the sidebar

## Usage

### Tracking Changes

The extension automatically starts tracking when activated. When you interact with GitHub Copilot or other AI agents:

1. The extension captures your prompt
2. Monitors file system changes
3. Creates a detailed record with diffs
4. Shows a notification when changes are tracked

### Viewing History

- **Sidebar**: Open the "Agent Changes" view in the activity bar
- **Command Palette**: Run `Agent Changes: View History`
- Click on any change to see full details
- Click on files to view diffs

### Exporting History

Run `Agent Changes: Export History` to export your complete change history in:
- JSON (machine-readable)
- CSV (spreadsheet-friendly)
- Markdown (documentation)

## Commands

- `Agent Changes: View History` - Browse all tracked changes
- `Agent Changes: Clear History` - Delete all change records
- `Agent Changes: Export History` - Export to file

## Storage

Changes are stored in:
- **Workspace State**: `.vscode/agent-changes/` (project-specific)
- **Extension Storage**: VS Code's storage URI (global)

Large diffs are stored separately in the file system to keep memory usage low.

## Requirements

- VS Code 1.85.0 or higher
- GitHub Copilot extension (optional but recommended)

## Extension Settings

Currently no configuration required - works out of the box!

## Known Issues

None yet! Please report issues on GitHub.

## Release Notes

### 0.1.0

Initial release:
- Basic change tracking
- Tree view for history
- Diff viewer
- Export functionality

## Development

```bash
# Install dependencies
npm install

# Compile
npm run compile

# Watch for changes
npm run watch

# Run extension
F5 in VS Code
```

## Contributing

Contributions welcome! Please submit issues and PRs on GitHub.

## License

MIT

---

**Enjoy tracking your AI agent changes!** 🚀
