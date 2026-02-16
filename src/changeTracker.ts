import * as vscode from 'vscode';
import * as path from 'path';
import * as crypto from 'crypto';
import { createTwoFilesPatch } from 'diff';
import { ChangeRecord, ChangeAction, FileChange, ChangeContext, StorageManager } from './types';

/**
 * Tracks changes made by AI agents in the workspace
 */
export class AgentChangeTracker {
  private fileWatcher: vscode.FileSystemWatcher | undefined;
  private pendingChanges: Map<string, PendingChange> = new Map();
  private fileSnapshots: Map<string, string> = new Map();
  private currentSessionId: string = '';
  private currentContext: ChangeContext | null = null;
  private autoCommitTimer: NodeJS.Timeout | undefined;
  private onChangeCommitted: vscode.EventEmitter<void> = new vscode.EventEmitter<void>();
  public readonly onDidCommitChange: vscode.Event<void> = this.onChangeCommitted.event;

  constructor(
    private storageManager: StorageManager,
    private outputChannel: vscode.OutputChannel
  ) {
    this.currentSessionId = this.generateSessionId();
  }

  /**
   * Start tracking file changes
   */
  startTracking(): void {
    // Watch all file changes in workspace
    this.fileWatcher = vscode.workspace.createFileSystemWatcher('**/*');
    
    this.fileWatcher.onDidCreate(uri => this.handleFileCreated(uri));
    this.fileWatcher.onDidChange(uri => this.handleFileChanged(uri));
    this.fileWatcher.onDidDelete(uri => this.handleFileDeleted(uri));
    
    // Listen to text document changes for better accuracy
    vscode.workspace.onDidChangeTextDocument(event => {
      this.handleTextDocumentChange(event);
    });

    this.outputChannel.appendLine('Agent Change Tracker: Started tracking changes');
  }

  /**
   * Stop tracking
   */
  stopTracking(): void {
    this.fileWatcher?.dispose();
    if (this.autoCommitTimer) {
      clearTimeout(this.autoCommitTimer);
    }
    this.outputChannel.appendLine('Agent Change Tracker: Stopped tracking');
  }

  /**
   * Dispose resources
   */
  dispose(): void {
    this.stopTracking();
    this.onChangeCommitted.dispose();
  }

  /**
   * Set context for the next change (from agent interaction)
   */
  setContext(context: ChangeContext): void {
    this.currentContext = context;
    this.outputChannel.appendLine(`Context set: ${context.userPrompt}`);
  }

  /**
   * Take a snapshot of a file before changes
   */
  async snapshotFile(uri: vscode.Uri): Promise<void> {
    try {
      const content = await vscode.workspace.fs.readFile(uri);
      this.fileSnapshots.set(uri.fsPath, Buffer.from(content).toString('utf-8'));
    } catch (error) {
      // File might not exist yet
      this.fileSnapshots.set(uri.fsPath, '');
    }
  }

  /**
   * Commit tracked changes as a change record
   */
  async commitChanges(agentName: string, summary?: string): Promise<void> {
    if (this.pendingChanges.size === 0) {
      this.outputChannel.appendLine('No pending changes to commit');
      return;
    }

    const fileChanges: FileChange[] = Array.from(this.pendingChanges.values()).map(pc => pc.fileChange);
    
    const record: ChangeRecord = {
      id: this.generateId(),
      timestamp: Date.now(),
      agentName,
      action: this.determineOverallAction(fileChanges),
      files: fileChanges,
      context: this.currentContext || {
        userPrompt: 'Manual file changes',
        sessionId: this.currentSessionId
      },
      summary: summary || this.generateSummary(fileChanges),
      metadata: {
        workspaceFolder: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || '',
        branch: await this.getCurrentBranch(),
        tags: []
      }
    };

    await this.storageManager.saveChange(record);
    
    // Clear pending changes
    this.pendingChanges.clear();
    this.fileSnapshots.clear();
    this.currentContext = null;

    this.outputChannel.appendLine(`Change committed: ${record.summary}`);
    
    // Fire event for UI refresh
    this.onChangeCommitted.fire();
    
    // Show notification
    vscode.window.showInformationMessage(
      `📝 Change tracked: ${record.summary}`,
      'View History'
    ).then(selection => {
      if (selection === 'View History') {
        vscode.commands.executeCommand('agentChangeTracker.viewHistory');
      }
    });
  }

  private async handleFileCreated(uri: vscode.Uri): Promise<void> {
    const content = await this.readFile(uri);
    const fileChange: FileChange = {
      path: this.getRelativePath(uri),
      action: ChangeAction.CREATE,
      afterContent: content,
      linesAdded: content.split('\n').length,
      linesRemoved: 0
    };

    this.pendingChanges.set(uri.fsPath, {
      uri,
      fileChange,
      timestamp: Date.now()
    });
    
    this.scheduleAutoCommit();
  }

  private async handleFileChanged(uri: vscode.Uri): Promise<void> {
    const beforeContent = this.fileSnapshots.get(uri.fsPath);
    const afterContent = await this.readFile(uri);
    
    if (beforeContent === undefined) {
      // No snapshot, take one now
      await this.snapshotFile(uri);
      return;
    }

    if (beforeContent === afterContent) {
      return; // No actual change
    }

    const diff = createTwoFilesPatch(
      this.getRelativePath(uri),
      this.getRelativePath(uri),
      beforeContent,
      afterContent,
      'before',
      'after'
    );

    const lines = afterContent.split('\n');
    const beforeLines = beforeContent.split('\n');
    const linesAdded = Math.max(0, lines.length - beforeLines.length);
    const linesRemoved = Math.max(0, beforeLines.length - lines.length);

    const fileChange: FileChange = {
      path: this.getRelativePath(uri),
      action: ChangeAction.MODIFY,
      beforeContent,
      afterContent,
      diff,
      linesAdded,
      linesRemoved
    };

    this.pendingChanges.set(uri.fsPath, {
      uri,
      fileChange,
      timestamp: Date.now()
    });
    
    this.scheduleAutoCommit();
  }

  private async handleFileDeleted(uri: vscode.Uri): Promise<void> {
    const beforeContent = this.fileSnapshots.get(uri.fsPath) || '';
    
    const fileChange: FileChange = {
      path: this.getRelativePath(uri),
      action: ChangeAction.DELETE,
      beforeContent,
      linesAdded: 0,
      linesRemoved: beforeContent.split('\n').length
    };

    this.pendingChanges.set(uri.fsPath, {
      uri,
      fileChange,
      timestamp: Date.now()
    });
    
    this.scheduleAutoCommit();
  }

  /**
   * Schedule automatic commit after inactivity
   */
  private scheduleAutoCommit(): void {
    // Clear existing timer
    if (this.autoCommitTimer) {
      clearTimeout(this.autoCommitTimer);
    }
    
    // Commit after 2 seconds of inactivity
    this.autoCommitTimer = setTimeout(async () => {
      if (this.pendingChanges.size > 0) {
        await this.commitChanges('User');
      }
    }, 2000);
  }

  private handleTextDocumentChange(event: vscode.TextDocumentChangeEvent): void {
    // Pre-snapshot files being edited
    if (event.contentChanges.length > 0 && !this.fileSnapshots.has(event.document.uri.fsPath)) {
      this.snapshotFile(event.document.uri);
    }
  }

  private async readFile(uri: vscode.Uri): Promise<string> {
    try {
      const content = await vscode.workspace.fs.readFile(uri);
      return Buffer.from(content).toString('utf-8');
    } catch {
      return '';
    }
  }

  private getRelativePath(uri: vscode.Uri): string {
    const workspaceFolder = vscode.workspace.getWorkspaceFolder(uri);
    if (workspaceFolder) {
      return path.relative(workspaceFolder.uri.fsPath, uri.fsPath);
    }
    return uri.fsPath;
  }

  private generateId(): string {
    return `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  }

  private generateSessionId(): string {
    return `session-${Date.now()}-${crypto.randomBytes(8).toString('hex')}`;
  }

  private determineOverallAction(fileChanges: FileChange[]): ChangeAction {
    const actions = fileChanges.map(fc => fc.action);
    if (actions.every(a => a === ChangeAction.CREATE)) return ChangeAction.CREATE;
    if (actions.every(a => a === ChangeAction.DELETE)) return ChangeAction.DELETE;
    if (actions.some(a => a === ChangeAction.REFACTOR)) return ChangeAction.REFACTOR;
    return ChangeAction.MODIFY;
  }

  private generateSummary(fileChanges: FileChange[]): string {
    const fileCount = fileChanges.length;
    const creates = fileChanges.filter(fc => fc.action === ChangeAction.CREATE).length;
    const modifies = fileChanges.filter(fc => fc.action === ChangeAction.MODIFY).length;
    const deletes = fileChanges.filter(fc => fc.action === ChangeAction.DELETE).length;

    let parts: string[] = [];
    if (creates > 0) parts.push(`created ${creates} file(s)`);
    if (modifies > 0) parts.push(`modified ${modifies} file(s)`);
    if (deletes > 0) parts.push(`deleted ${deletes} file(s)`);

    return parts.join(', ') || `Changed ${fileCount} file(s)`;
  }

  private async getCurrentBranch(): Promise<string | undefined> {
    try {
      const gitExtension = vscode.extensions.getExtension('vscode.git')?.exports;
      const git = gitExtension?.getAPI(1);
      if (git && git.repositories.length > 0) {
        return git.repositories[0].state.HEAD?.name;
      }
    } catch {
      // Git not available
    }
    return undefined;
  }
}

interface PendingChange {
  uri: vscode.Uri;
  fileChange: FileChange;
  timestamp: number;
}
