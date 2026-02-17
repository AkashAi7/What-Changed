import * as vscode from 'vscode';
import { ChangeRecord } from './types';
import { VSCodeStorageManager } from './storage';

/**
 * Tree view provider for displaying change history
 */
export class ChangeHistoryProvider implements vscode.TreeDataProvider<ChangeHistoryItem> {
  private _onDidChangeTreeData = new vscode.EventEmitter<ChangeHistoryItem | undefined | null | void>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  constructor(private storageManager: VSCodeStorageManager) {}

  refresh(): void {
    this._onDidChangeTreeData.fire();
  }

  getTreeItem(element: ChangeHistoryItem): vscode.TreeItem {
    return element;
  }

  async getChildren(element?: ChangeHistoryItem): Promise<ChangeHistoryItem[]> {
    if (!element) {
      // Root level - show all change records
      const changes = await this.storageManager.getChanges();
      return changes.map(change => new ChangeRecordItem(change));
    } else if (element instanceof ChangeRecordItem) {
      // Show files in this change
      return element.change.files.map(file => new FileChangeItem(file.path, file.action, element.change.id));
    }
    return [];
  }
}

class ChangeHistoryItem extends vscode.TreeItem {
  constructor(
    public readonly label: string,
    public readonly collapsibleState: vscode.TreeItemCollapsibleState
  ) {
    super(label, collapsibleState);
  }
}

class ChangeRecordItem extends ChangeHistoryItem {
  constructor(public readonly change: ChangeRecord) {
    super(
      `${new Date(change.timestamp).toLocaleString()} - ${change.summary}`,
      vscode.TreeItemCollapsibleState.Collapsed
    );
    
    this.description = change.agentName;
    this.tooltip = new vscode.MarkdownString();
    this.tooltip.appendMarkdown(`**Agent:** ${change.agentName}\n\n`);
    this.tooltip.appendMarkdown(`**Summary:** ${change.summary}\n\n`);
    this.tooltip.appendMarkdown(`**User Prompt:** ${change.context.userPrompt}\n\n`);
    this.tooltip.appendMarkdown(`**Files:** ${change.files.length}\n\n`);
    
    if (change.analysis) {
      this.tooltip.appendMarkdown(`**Type:** ${change.analysis.changeType}\n`);
      this.tooltip.appendMarkdown(`**Complexity:** ${change.analysis.complexity.level}\n`);
    }
    
    this.contextValue = 'changeRecord';
    this.iconPath = new vscode.ThemeIcon('git-commit');
    
    // Command to view quick summary
    this.command = {
      command: 'agentChangeTracker.viewQuickSummary',
      title: 'View Quick Summary',
      arguments: [change]
    };
  }
}

class FileChangeItem extends ChangeHistoryItem {
  constructor(
    public readonly filePath: string,
    public readonly action: string,
    public readonly changeId: string
  ) {
    super(filePath, vscode.TreeItemCollapsibleState.None);
    
    this.description = action;
    this.contextValue = 'fileChange';
    this.iconPath = this.getIconForAction(action);
    
    // Command to view diff
    this.command = {
      command: 'agentChangeTracker.viewFileDiff',
      title: 'View Diff',
      arguments: [changeId, filePath]
    };
  }

  private getIconForAction(action: string): vscode.ThemeIcon {
    switch (action) {
      case 'create': return new vscode.ThemeIcon('new-file', new vscode.ThemeColor('gitDecoration.addedResourceForeground'));
      case 'modify': return new vscode.ThemeIcon('edit', new vscode.ThemeColor('gitDecoration.modifiedResourceForeground'));
      case 'delete': return new vscode.ThemeIcon('trash', new vscode.ThemeColor('gitDecoration.deletedResourceForeground'));
      default: return new vscode.ThemeIcon('file');
    }
  }
}
