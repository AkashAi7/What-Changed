import * as vscode from 'vscode';
import { ChangeContext } from './types';
import { AgentChangeTracker } from './changeTracker';
import { AISummaryGenerator } from './aiSummaryGenerator';

/**
 * Enhanced integration with GitHub Copilot Chat using proper SDK features
 * Leverages Language Model API (vscode.lm) for AI-powered analysis
 */
export class CopilotIntegration {
  private activeTrackingSessions = new Map<string, TrackingSession>();
  private copilotModel: vscode.LanguageModelChat | undefined;
  private outputChannel: vscode.OutputChannel;

  constructor(
    private changeTracker: AgentChangeTracker,
    private aiSummaryGenerator: AISummaryGenerator,
    outputChannel: vscode.OutputChannel
  ) {
    this.outputChannel = outputChannel;
    this.initializeCopilotModel();
  }

  /**
   * Initialize GitHub Copilot Language Model
   */
  private async initializeCopilotModel(): Promise<void> {
    try {
      const models = await vscode.lm.selectChatModels({ vendor: 'copilot', family: 'gpt-4o' });
      if (models.length > 0) {
        this.copilotModel = models[0];
        this.outputChannel.appendLine(`✓ Copilot model ready: ${this.copilotModel.name}`);
      } else {
        // Fallback to any Copilot model
        const fallbackModels = await vscode.lm.selectChatModels({ vendor: 'copilot' });
        if (fallbackModels.length > 0) {
          this.copilotModel = fallbackModels[0];
          this.outputChannel.appendLine(`✓ Copilot model ready (fallback): ${this.copilotModel.name}`);
        }
      }
    } catch (error) {
      this.outputChannel.appendLine(`⚠ Failed to initialize Copilot model: ${error}`);
    }
  }

  /**
   * Monitor Copilot chat interactions and track changes using SDK features
   */
  async monitorCopilotChat(
    request: vscode.ChatRequest,
    chatContext: vscode.ChatContext,
    response: vscode.ChatResponseStream,
    token: vscode.CancellationToken
  ): Promise<void> {
    const sessionId = this.generateSessionId();
    
    // Extract Copilot-specific context (files, selections, codebase references)
    const copilotContext = this.extractCopilotReferences(request);
    
    const session: TrackingSession = {
      id: sessionId,
      startTime: Date.now(),
      userPrompt: request.prompt,
      chatContext,
      copilotReferences: copilotContext,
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
        conversationContext: JSON.stringify({
          chatHistory: chatContext.history.length,
          copilotReferences: copilotContext
        })
      };

      this.changeTracker.setContext(context);

      // Use Copilot to predict what changes will be made
      if (this.copilotModel) {
        const prediction = await this.predictChangesWithCopilot(request.prompt, copilotContext);
        this.outputChannel.appendLine(`AI Prediction: ${prediction}`);
      }

      // Monitor for file changes with a timeout
      this.scheduleChangeCommit(sessionId);

    } catch (error) {
      this.outputChannel.appendLine(`Error in Copilot monitoring: ${error}`);
    }
  }

  /**
   * Extract Copilot-specific references from chat request
   * Captures #file, #selection, #codebase variables
   */
  private extractCopilotReferences(request: vscode.ChatRequest): CopilotReferences {
    const refs: CopilotReferences = {
      files: [],
      selections: [],
      codebaseWide: false,
      symbols: []
    };

    if (request.references) {
      for (const ref of request.references) {
        // File references (#file)
        if (ref.id === 'vscode.file' && ref.value) {
          const uri = this.extractUriFromReference(ref.value);
          if (uri) refs.files.push(uri);
        }
        
        // Selection references (#selection)
        else if (ref.id === 'vscode.selection' && ref.value) {
          refs.selections.push(ref.value);
        }
        
        // Codebase-wide search (#codebase)
        else if (ref.id === 'vscode.codebase') {
          refs.codebaseWide = true;
        }
        
        // Symbol references
        else if (ref.id === 'vscode.symbol' && ref.value) {
          refs.symbols.push(ref.value);
        }
      }
    }

    return refs;
  }

  /**
   * Extract URI from reference value
   */
  private extractUriFromReference(value: any): string | null {
    if (typeof value === 'string') {
      return value;
    } else if (typeof value === 'object' && value.uri) {
      return value.uri.toString();
    }
    return null;
  }

  /**
   * Use Copilot to predict what changes will be made
   */
  private async predictChangesWithCopilot(prompt: string, context: CopilotReferences): Promise<string> {
    if (!this.copilotModel) return 'Copilot unavailable';

    try {
      const fileList = context.files.length > 0 
        ? `\n\nReferenced files:\n${context.files.join('\n')}` 
        : '';
      
      const predictionPrompt = `User requested: "${prompt}"${fileList}

Briefly predict what code changes will likely be made (1-2 sentences). Focus on the files and type of changes.`;

      const messages = [vscode.LanguageModelChatMessage.User(predictionPrompt)];
      const response = await this.copilotModel.sendRequest(
        messages, 
        {}, 
        new vscode.CancellationTokenSource().token
      );

      let prediction = '';
      for await (const fragment of response.text) {
        prediction += fragment;
      }

      return prediction.trim();
    } catch (error) {
      this.outputChannel.appendLine(`Prediction failed: ${error}`);
      return 'Unable to predict changes';
    }
  }

  /**
   * Snapshot all files that might be modified
   */
  private async snapshotWorkspaceFiles(session: TrackingSession): Promise<void> {
    // Snapshot files from Copilot references
    for (const fileUri of session.copilotReferences.files) {
      try {
        const uri = vscode.Uri.parse(fileUri);
        await this.changeTracker.snapshotFile(uri);
        session.filesSnapshotted.add(uri.fsPath);
      } catch (error) {
        this.outputChannel.appendLine(`Failed to snapshot: ${fileUri}`);
      }
    }

    // Snapshot all open files
    for (const doc of vscode.workspace.textDocuments) {
      if (doc.uri.scheme === 'file' && !doc.isUntitled) {
        await this.changeTracker.snapshotFile(doc.uri);
        session.filesSnapshotted.add(doc.uri.fsPath);
      }
    }

    // If codebase-wide, snapshot more aggressively
    if (session.copilotReferences.codebaseWide) {
      const workspaceFiles = await vscode.workspace.findFiles('**/*.{ts,js,tsx,jsx,py,java,cs}', '**/node_modules/**', 50);
      for (const file of workspaceFiles) {
        await this.changeTracker.snapshotFile(file);
        session.filesSnapshotted.add(file.fsPath);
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
        // Use AI to generate summary
        const summary = await this.aiSummaryGenerator.generateChangeSummary(
          session.userPrompt,
          [],
          JSON.stringify(session.copilotReferences)
        );
        
        await this.changeTracker.commitChanges(
          'GitHub Copilot',
          summary
        );
        
        this.activeTrackingSessions.delete(sessionId);
        this.outputChannel.appendLine(`Session ${sessionId} committed with AI summary`);
      }
    }, 3000);
  }

  private generateSessionId(): string {
    return `copilot-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }
}

/**
 * Tracking session for monitoring Copilot interactions
 */
interface TrackingSession {
  id: string;
  startTime: number;
  userPrompt: string;
  chatContext: vscode.ChatContext;
  copilotReferences: CopilotReferences;
  filesSnapshotted: Set<string>;
}

/**
 * Copilot-specific references extracted from chat request
 * Includes #file, #selection, #codebase, and symbol references
 */
interface CopilotReferences {
  files: string[];            // #file references
  selections: any[];          // #selection references
  codebaseWide: boolean;      // #codebase flag
  symbols: any[];             // Symbol references
}

/**
 * Future: Language Model Middleware for intercepting all AI operations
 */
export class LanguageModelMiddleware {
  async intercept(
    modelRequest: vscode.LanguageModelChatMessage[],
    options: any,
    next: () => Promise<vscode.LanguageModelChatResponse>
  ): Promise<vscode.LanguageModelChatResponse> {
    const startTime = Date.now();
    const result = await next();
    const duration = Date.now() - startTime;
    console.log(`LM Response in ${duration}ms`);
    return result;
  }
}
