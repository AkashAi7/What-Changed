import * as vscode from 'vscode';
import { ChangeRecord, FileChange, ChangeAction } from './types';
import { VSCodeStorageManager } from './storage';

/**
 * Provides rollback and undo functionality for tracked changes
 */
export class ChangeRollbackManager {
  constructor(
    private storageManager: VSCodeStorageManager,
    private outputChannel: vscode.OutputChannel
  ) {}

  /**
   * Generate a quick summary of changes
   */
  generateQuickSummary(change: ChangeRecord): QuickSummary {
    const implemented: string[] = [];
    const removed: string[] = [];
    const modified: string[] = [];
    
    for (const file of change.files) {
      const filename = file.path.split(/[/\\]/).pop() || file.path;
      
      switch (file.action) {
        case ChangeAction.CREATE:
          implemented.push(`➕ ${filename} (${file.linesAdded} lines)`);
          break;
        case ChangeAction.DELETE:
          removed.push(`➖ ${filename} (${file.linesRemoved} lines removed)`);
          break;
        case ChangeAction.MODIFY:
          const netChange = file.linesAdded - file.linesRemoved;
          const changeStr = netChange > 0 ? `+${netChange}` : `${netChange}`;
          modified.push(`📝 ${filename} (${changeStr} lines)`);
          break;
      }
    }
    
    return {
      implemented,
      removed,
      modified,
      canRollback: this.canRollback(change),
      rollbackRisks: this.analyzeRollbackRisks(change)
    };
  }

  /**
   * Check if a change can be rolled back
   */
  canRollback(change: ChangeRecord): boolean {
    // Can rollback if we have the before content
    return change.files.every(file => {
      if (file.action === ChangeAction.CREATE) {
        return true; // Can delete created files
      }
      if (file.action === ChangeAction.DELETE || file.action === ChangeAction.MODIFY) {
        return file.beforeContent !== undefined; // Need before content to restore
      }
      return false;
    });
  }

  /**
   * Analyze risks of rolling back
   */
  analyzeRollbackRisks(change: ChangeRecord): RollbackRisk[] {
    const risks: RollbackRisk[] = [];
    
    // Check if files have been modified since this change
    for (const file of change.files) {
      const currentExists = this.fileCurrentlyExists(file.path);
      
      if (file.action === ChangeAction.CREATE && !currentExists) {
        risks.push({
          level: 'low',
          description: `File ${file.path} no longer exists (already removed)`,
          action: 'skip'
        });
      } else if (file.action === ChangeAction.DELETE && currentExists) {
        risks.push({
          level: 'medium',
          description: `File ${file.path} has been recreated since deletion`,
          action: 'will-delete'
        });
      } else if (file.action === ChangeAction.MODIFY) {
        // Check if file has been modified since
        risks.push({
          level: 'medium',
          description: `${file.path} may have newer changes that will be lost`,
          action: 'will-overwrite'
        });
      }
    }
    
    // Check for dependent changes
    if (change.analysis?.crossFileImpacts && change.analysis.crossFileImpacts.length > 0) {
      risks.push({
        level: 'high',
        description: `${change.analysis.crossFileImpacts.length} files may depend on these changes`,
        action: 'verify-dependencies'
      });
    }
    
    return risks;
  }

  /**
   * Perform rollback of a change
   */
  async rollback(change: ChangeRecord): Promise<RollbackResult> {
    if (!this.canRollback(change)) {
      return {
        success: false,
        message: 'Cannot rollback: Missing required content data',
        filesAffected: []
      };
    }

    const filesAffected: string[] = [];
    const errors: string[] = [];

    this.outputChannel.appendLine(`Starting rollback of change: ${change.id}`);

    for (const file of change.files) {
      try {
        const uri = this.resolveFileUri(file.path, change.metadata.workspaceFolder);
        
        switch (file.action) {
          case ChangeAction.CREATE:
            // Delete the created file
            await this.deleteFile(uri);
            filesAffected.push(`Deleted: ${file.path}`);
            break;
            
          case ChangeAction.DELETE:
            // Restore the deleted file
            if (file.beforeContent) {
              await this.restoreFile(uri, file.beforeContent);
              filesAffected.push(`Restored: ${file.path}`);
            }
            break;
            
          case ChangeAction.MODIFY:
            // Restore previous version
            if (file.beforeContent) {
              await this.restoreFile(uri, file.beforeContent);
              filesAffected.push(`Reverted: ${file.path}`);
            }
            break;
        }
        
        this.outputChannel.appendLine(`✓ Rolled back: ${file.path}`);
      } catch (error) {
        const errorMsg = `Failed to rollback ${file.path}: ${error}`;
        errors.push(errorMsg);
        this.outputChannel.appendLine(`✗ ${errorMsg}`);
      }
    }

    const success = errors.length === 0;
    const message = success 
      ? `Successfully rolled back ${filesAffected.length} files`
      : `Partial rollback: ${filesAffected.length} succeeded, ${errors.length} failed`;

    return {
      success,
      message,
      filesAffected,
      errors: errors.length > 0 ? errors : undefined
    };
  }

  /**
   * Create a snapshot before rollback (safety net)
   */
  async createPreRollbackSnapshot(change: ChangeRecord): Promise<ChangeRecord> {
    const snapshotFiles: FileChange[] = [];
    
    for (const file of change.files) {
      try {
        const uri = this.resolveFileUri(file.path, change.metadata.workspaceFolder);
        const currentContent = await this.readFile(uri);
        
        snapshotFiles.push({
          path: file.path,
          action: ChangeAction.MODIFY,
          beforeContent: currentContent,
          afterContent: '', // Will be set during rollback
          linesAdded: 0,
          linesRemoved: 0
        });
      } catch {
        // File doesn't exist, skip
      }
    }
    
    const snapshot: ChangeRecord = {
      id: `snapshot-${change.id}-${Date.now()}`,
      timestamp: Date.now(),
      agentName: 'System',
      action: ChangeAction.MODIFY,
      files: snapshotFiles,
      context: {
        userPrompt: `Pre-rollback snapshot of change ${change.id}`,
        sessionId: `rollback-${Date.now()}`
      },
      summary: `Snapshot before rolling back: ${change.summary}`,
      metadata: change.metadata
    };
    
    await this.storageManager.saveChange(snapshot);
    return snapshot;
  }

  // Helper methods

  private fileCurrentlyExists(filePath: string): boolean {
    try {
      const workspaceFolder = vscode.workspace.workspaceFolders?.[0];
      if (!workspaceFolder) return false;
      
      const uri = vscode.Uri.joinPath(workspaceFolder.uri, filePath);
      // This is synchronous check - in real implementation, use fs.stat async
      return true; // Simplified
    } catch {
      return false;
    }
  }

  private resolveFileUri(relativePath: string, workspaceFolder: string): vscode.Uri {
    const workspace = vscode.workspace.workspaceFolders?.[0];
    if (workspace) {
      return vscode.Uri.joinPath(workspace.uri, relativePath);
    }
    return vscode.Uri.file(relativePath);
  }

  private async deleteFile(uri: vscode.Uri): Promise<void> {
    await vscode.workspace.fs.delete(uri);
  }

  private async restoreFile(uri: vscode.Uri, content: string): Promise<void> {
    // Ensure directory exists
    const dirUri = vscode.Uri.joinPath(uri, '..');
    try {
      await vscode.workspace.fs.createDirectory(dirUri);
    } catch {
      // Directory might already exist
    }
    
    await vscode.workspace.fs.writeFile(uri, Buffer.from(content, 'utf-8'));
  }

  private async readFile(uri: vscode.Uri): Promise<string> {
    const content = await vscode.workspace.fs.readFile(uri);
    return Buffer.from(content).toString('utf-8');
  }

  /**
   * Generate markdown summary for quick view
   */
  generateMarkdownSummary(change: ChangeRecord, summary: QuickSummary): string {
    let md = `# 📋 Quick Change Summary\n\n`;
    md += `**Date:** ${new Date(change.timestamp).toLocaleString()}\n`;
    md += `**Agent:** ${change.agentName}\n`;
    md += `**Type:** ${change.analysis?.changeType || change.action}\n\n`;
    
    md += `---\n\n`;
    
    // What was implemented
    if (summary.implemented.length > 0) {
      md += `## ✅ Implemented\n\n`;
      for (const item of summary.implemented) {
        md += `- ${item}\n`;
      }
      md += `\n`;
    }
    
    // What was modified
    if (summary.modified.length > 0) {
      md += `## 📝 Modified\n\n`;
      for (const item of summary.modified) {
        md += `- ${item}\n`;
      }
      md += `\n`;
    }
    
    // What was removed
    if (summary.removed.length > 0) {
      md += `## 🗑️ Removed\n\n`;
      for (const item of summary.removed) {
        md += `- ${item}\n`;
      }
      md += `\n`;
    }
    
    md += `---\n\n`;
    
    // Repercussions
    md += `## 🔮 Repercussions\n\n`;
    
    if (change.analysis) {
      md += `**Impact Scope:** ${change.analysis.impactScope}\n\n`;
      
      if (change.analysis.affectedComponents.length > 0) {
        md += `**Affected Components:**\n`;
        for (const comp of change.analysis.affectedComponents) {
          md += `- ${comp}\n`;
        }
        md += `\n`;
      }
      
      if (change.analysis.crossFileImpacts && change.analysis.crossFileImpacts.length > 0) {
        md += `**Cross-File Impact:**\n`;
        for (const impact of change.analysis.crossFileImpacts) {
          md += `- ${impact.description}\n`;
        }
        md += `\n`;
      }
      
      if (change.analysis.risks.length > 0) {
        md += `**Risks:**\n`;
        for (const risk of change.analysis.risks) {
          const emoji = risk.level === 'high' ? '🔴' : risk.level === 'medium' ? '🟡' : '🟢';
          md += `- ${emoji} ${risk.description}\n`;
        }
        md += `\n`;
      }
    } else {
      md += `_No impact analysis available_\n\n`;
    }
    
    md += `---\n\n`;
    
    // Rollback information
    md += `## ⏪ Rollback Capability\n\n`;
    
    if (summary.canRollback) {
      md += `✅ **This change can be rolled back**\n\n`;
      
      if (summary.rollbackRisks.length > 0) {
        md += `**Rollback Considerations:**\n`;
        for (const risk of summary.rollbackRisks) {
          const emoji = risk.level === 'high' ? '⚠️' : risk.level === 'medium' ? '⚡' : 'ℹ️';
          md += `- ${emoji} ${risk.description}\n`;
          md += `  - Action: ${risk.action}\n`;
        }
        md += `\n`;
      } else {
        md += `No rollback risks identified. Safe to revert.\n\n`;
      }
      
      md += `**To rollback:** Use command "Agent Changes: Rollback Change"\n\n`;
    } else {
      md += `❌ **Cannot rollback this change** - Missing required data\n\n`;
    }
    
    return md;
  }
}

// Types

export interface QuickSummary {
  implemented: string[];
  removed: string[];
  modified: string[];
  canRollback: boolean;
  rollbackRisks: RollbackRisk[];
}

export interface RollbackRisk {
  level: 'low' | 'medium' | 'high';
  description: string;
  action: 'skip' | 'will-delete' | 'will-overwrite' | 'verify-dependencies';
}

export interface RollbackResult {
  success: boolean;
  message: string;
  filesAffected: string[];
  errors?: string[];
}
