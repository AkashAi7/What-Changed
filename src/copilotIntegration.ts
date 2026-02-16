import * as vscode from 'vscode';
import { ChangeContext } from './types';
import { AgentChangeTracker } from './changeTracker';

/**
 * Enhanced integration with GitHub Copilot Chat
 * This module provides deeper integration with Copilot's agent workflows
 */
export class CopilotIntegration {
  private activeTrackingSessions = new Map<string, TrackingSession>();

  constructor(private changeTracker: AgentChangeTracker) {}

  /**
   * Monitor Copilot chat interactions and track changes
   */
  async monitorCopilotChat(
    request: vscode.ChatRequest,
    chatContext: vscode.ChatContext,
    response: vscode.ChatResponseStream,
    token: vscode.CancellationToken
  ): Promise<void> {
    const sessionId = this.generateSessionId();
    const session: TrackingSession = {
      id: sessionId,
      startTime: Date.now(),
      userPrompt: request.prompt,
      chatContext,
      filesSnapshotted: new Set()
    };

    this.activeTrackingSessions.set(sessionId, session);

    try {
      // Snapshot all relevant files before agent makes changes
      await this.snapshotWorkspaceFiles(session);

      // Set context for change tracking
      const context: ChangeContext = {
        userPrompt: request.prompt,
        sessionId,
        conversationContext: this.extractConversationContext(chatContext)
      };

      this.changeTracker.setContext(context);

      // Monitor for file changes with a timeout
      this.scheduleChangeCommit(sessionId);

    } catch (error) {
      console.error('Error in Copilot monitoring:', error);
    }
  }

  /**
   * Snapshot all files that might be modified
   */
  private async snapshotWorkspaceFiles(session: TrackingSession): Promise<void> {
    // Snapshot all open files
    for (const doc of vscode.workspace.textDocuments) {
      if (doc.uri.scheme === 'file' && !doc.isUntitled) {
        await this.changeTracker.snapshotFile(doc.uri);
        session.filesSnapshotted.add(doc.uri.fsPath);
      }
    }

    // Also snapshot files mentioned in the prompt
    const mentionedFiles = this.extractFileMentions(session.userPrompt);
    for (const filePath of mentionedFiles) {
      try {
        const uri = vscode.Uri.file(filePath);
        await this.changeTracker.snapshotFile(uri);
        session.filesSnapshotted.add(uri.fsPath);
      } catch {
        // File might not exist
      }
    }
  }

  /**
   * Schedule automatic commit of changes after agent activity
   */
  private scheduleChangeCommit(sessionId: string): void {
    // Wait 3 seconds after last activity before committing
    setTimeout(async () => {
      const session = this.activeTrackingSessions.get(sessionId);
      if (session) {
        await this.changeTracker.commitChanges(
          'GitHub Copilot',
          this.generateSmartSummary(session)
        );
        this.activeTrackingSessions.delete(sessionId);
      }
    }, 3000);
  }

  /**
   * Extract file mentions from user prompt
   */
  private extractFileMentions(prompt: string): string[] {
    const files: string[] = [];
    
    // Match file patterns like: src/file.ts, ./components/Button.tsx
    const filePattern = /(?:^|\s)(?:\.\/)?([a-zA-Z0-9_\-\/]+\.[a-zA-Z]+)/g;
    let match;
    
    while ((match = filePattern.exec(prompt)) !== null) {
      if (vscode.workspace.workspaceFolders) {
        const fullPath = vscode.Uri.joinPath(
          vscode.workspace.workspaceFolders[0].uri,
          match[1]
        ).fsPath;
        files.push(fullPath);
      }
    }
    
    return files;
  }

  /**
   * Extract relevant conversation context
   */
  private extractConversationContext(chatContext: vscode.ChatContext): string {
    const history = chatContext.history.slice(-3); // Last 3 messages
    return history.map(msg => {
      if (msg instanceof vscode.ChatRequestTurn) {
        return `User: ${msg.prompt}`;
      } else if (msg instanceof vscode.ChatResponseTurn) {
        // Extract text from response
        return `Agent: ${this.extractResponseText(msg)}`;
      }
      return '';
    }).join('\n');
  }

  /**
   * Extract text from chat response
   */
  private extractResponseText(turn: vscode.ChatResponseTurn): string {
    // Note: In real implementation, we'd parse the response parts
    return '[Response content]';
  }

  /**
   * Generate a smart summary based on the session
   */
  private generateSmartSummary(session: TrackingSession): string {
    const duration = Date.now() - session.startTime;
    const fileCount = session.filesSnapshotted.size;
    
    // Extract action from prompt
    const action = this.inferActionFromPrompt(session.userPrompt);
    
    return `${action} (${fileCount} files, ${(duration / 1000).toFixed(1)}s)`;
  }

  /**
   * Infer the type of action from the user prompt
   */
  private inferActionFromPrompt(prompt: string): string {
    const lower = prompt.toLowerCase();
    
    if (lower.includes('create') || lower.includes('add') || lower.includes('new')) {
      return 'Created new code';
    } else if (lower.includes('refactor') || lower.includes('clean') || lower.includes('improve')) {
      return 'Refactored code';
    } else if (lower.includes('fix') || lower.includes('bug') || lower.includes('error')) {
      return 'Fixed issue';
    } else if (lower.includes('delete') || lower.includes('remove')) {
      return 'Removed code';
    } else if (lower.includes('update') || lower.includes('change') || lower.includes('modify')) {
      return 'Updated code';
    } else if (lower.includes('test')) {
      return 'Added tests';
    } else if (lower.includes('document') || lower.includes('comment')) {
      return 'Updated documentation';
    }
    
    return 'Modified code';
  }

  private generateSessionId(): string {
    return `copilot-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }
}

interface TrackingSession {
  id: string;
  startTime: number;
  userPrompt: string;
  chatContext: vscode.ChatContext;
  filesSnapshotted: Set<string>;
}

/**
 * Future: Register as a language model middleware
 * This would allow intercepting all LLM calls, not just chat
 */
export class LanguageModelMiddleware {
  // When the API is available, we can intercept:
  // - Code completions
  // - Inline chat edits
  // - Notebook cell generations
  // - Terminal command suggestions
  
  async intercept(
    modelRequest: any,
    next: () => Promise<any>
  ): Promise<any> {
    // Capture request
    const startTime = Date.now();
    
    // Let the model run
    const result = await next();
    
    // Capture response and track changes
    const duration = Date.now() - startTime;
    
    // Track what changed
    // ...
    
    return result;
  }
}
