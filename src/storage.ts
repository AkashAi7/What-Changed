import * as vscode from 'vscode';
import { ChangeRecord, ChangeHistoryQuery, StorageManager } from './types';

/**
 * Manages storage of change records using VS Code's storage API
 */
export class VSCodeStorageManager implements StorageManager {
  private readonly STORAGE_KEY = 'agentChangeHistory';
  private readonly MAX_HISTORY_SIZE = 1000;

  constructor(
    private context: vscode.ExtensionContext,
    private globalStorage: boolean = false
  ) {}

  private getStorage(): vscode.Memento {
    return this.globalStorage 
      ? this.context.globalState 
      : this.context.workspaceState;
  }

  async saveChange(change: ChangeRecord): Promise<void> {
    const storage = this.getStorage();
    const history = await this.getChanges();
    
    // Add new change at the beginning
    history.unshift(change);
    
    // Trim history if it exceeds max size
    if (history.length > this.MAX_HISTORY_SIZE) {
      history.splice(this.MAX_HISTORY_SIZE);
    }
    
    await storage.update(this.STORAGE_KEY, history);
    
    // Also save to file system for large diffs
    await this.saveLargeDiffs(change);
  }

  async getChanges(query?: ChangeHistoryQuery): Promise<ChangeRecord[]> {
    const storage = this.getStorage();
    let history: ChangeRecord[] = storage.get(this.STORAGE_KEY, []);
    
    if (!query) {
      return history;
    }
    
    // Apply filters
    return history.filter(change => {
      if (query.startDate && change.timestamp < query.startDate) return false;
      if (query.endDate && change.timestamp > query.endDate) return false;
      if (query.agentName && change.agentName !== query.agentName) return false;
      if (query.action && !change.files.some(f => f.action === query.action)) return false;
      if (query.filePattern) {
        const pattern = new RegExp(query.filePattern, 'i');
        if (!change.files.some(f => pattern.test(f.path))) return false;
      }
      if (query.searchText) {
        const searchLower = query.searchText.toLowerCase();
        const matchesSummary = change.summary.toLowerCase().includes(searchLower);
        const matchesContext = change.context.userPrompt.toLowerCase().includes(searchLower);
        if (!matchesSummary && !matchesContext) return false;
      }
      return true;
    });
  }

  async getChangeById(id: string): Promise<ChangeRecord | undefined> {
    const history = await this.getChanges();
    return history.find(change => change.id === id);
  }

  async deleteChange(id: string): Promise<void> {
    const storage = this.getStorage();
    const history = await this.getChanges();
    const filtered = history.filter(change => change.id !== id);
    await storage.update(this.STORAGE_KEY, filtered);
  }

  async clearHistory(): Promise<void> {
    const storage = this.getStorage();
    await storage.update(this.STORAGE_KEY, []);
    
    // Clear file system storage
    const storageUri = this.context.storageUri || this.context.globalStorageUri;
    if (storageUri) {
      try {
        await vscode.workspace.fs.delete(storageUri, { recursive: true, useTrash: false });
      } catch (error) {
        console.error('Error clearing file storage:', error);
      }
    }
  }

  async exportHistory(format: 'json' | 'csv' | 'markdown'): Promise<string> {
    const history = await this.getChanges();
    
    switch (format) {
      case 'json':
        return JSON.stringify(history, null, 2);
      
      case 'csv':
        return this.exportToCsv(history);
      
      case 'markdown':
        return this.exportToMarkdown(history);
      
      default:
        throw new Error(`Unsupported export format: ${format}`);
    }
  }

  private async saveLargeDiffs(change: ChangeRecord): Promise<void> {
    const storageUri = this.context.storageUri || this.context.globalStorageUri;
    if (!storageUri) return;
    
    // Create diffs directory
    const diffsDir = vscode.Uri.joinPath(storageUri, 'diffs', change.id);
    
    for (const fileChange of change.files) {
      if (fileChange.diff && fileChange.diff.length > 10000) {
        const diffUri = vscode.Uri.joinPath(diffsDir, `${Buffer.from(fileChange.path).toString('base64')}.diff`);
        await vscode.workspace.fs.writeFile(diffUri, Buffer.from(fileChange.diff, 'utf-8'));
      }
    }
  }

  private exportToCsv(history: ChangeRecord[]): string {
    const headers = ['Timestamp', 'Agent', 'Action', 'Files', 'Summary'];
    const rows = history.map(change => [
      new Date(change.timestamp).toISOString(),
      change.agentName,
      change.files.map(f => f.action).join(';'),
      change.files.map(f => f.path).join(';'),
      change.summary.replace(/,/g, ';')
    ]);
    
    return [headers, ...rows].map(row => row.join(',')).join('\n');
  }

  private exportToMarkdown(history: ChangeRecord[]): string {
    let markdown = '# Agent Change History\n\n';
    
    for (const change of history) {
      markdown += `## ${new Date(change.timestamp).toLocaleString()}\n\n`;
      markdown += `**Agent:** ${change.agentName}\n\n`;
      markdown += `**Summary:** ${change.summary}\n\n`;
      markdown += `**User Prompt:** ${change.context.userPrompt}\n\n`;
      markdown += `### Files Changed:\n`;
      
      for (const file of change.files) {
        markdown += `- \`${file.path}\` - ${file.action} (+${file.linesAdded}/-${file.linesRemoved})\n`;
      }
      
      markdown += '\n---\n\n';
    }
    
    return markdown;
  }
}
