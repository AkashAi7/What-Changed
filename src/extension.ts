import * as vscode from 'vscode';
import { VSCodeStorageManager } from './storage';
import { AgentChangeTracker } from './changeTracker';
import { ChangeHistoryProvider } from './treeView';
import { ChangeRecord, ChangeContext } from './types';
import { ChangeRollbackManager } from './rollbackManager';
import { AISummaryGenerator } from './aiSummaryGenerator';

let storageManager: VSCodeStorageManager;
let changeTracker: AgentChangeTracker;
let historyProvider: ChangeHistoryProvider;
let rollbackManager: ChangeRollbackManager;
let aiSummaryGenerator: AISummaryGenerator;
let outputChannel: vscode.OutputChannel;

export function activate(context: vscode.ExtensionContext) {
  outputChannel = vscode.window.createOutputChannel('Agent Change Tracker');
  outputChannel.appendLine('Agent Change Tracker extension activated');

  // Initialize AI-powered summary generator
  aiSummaryGenerator = new AISummaryGenerator(outputChannel);
  aiSummaryGenerator.initialize().then(success => {
    if (success) {
      outputChannel.appendLine('✓ GitHub Copilot SDK integration active');
    } else {
      outputChannel.appendLine('⚠ GitHub Copilot not available - using fallback mode');
    }
  });

  // Initialize storage and tracker
  storageManager = new VSCodeStorageManager(context, false);
  changeTracker = new AgentChangeTracker(storageManager, outputChannel, aiSummaryGenerator);
  rollbackManager = new ChangeRollbackManager(storageManager, outputChannel);
  changeTracker.startTracking();

  // Initialize tree view
  historyProvider = new ChangeHistoryProvider(storageManager);
  const treeView = vscode.window.createTreeView('agentChangeHistory', {
    treeDataProvider: historyProvider
  });

  // Refresh tree view when changes are committed
  changeTracker.onDidCommitChange(() => {
    historyProvider.refresh();
    outputChannel.appendLine('Tree view refreshed after commit');
  });

  // Register commands
  context.subscriptions.push(
    vscode.commands.registerCommand('agentChangeTracker.viewHistory', viewHistory),
    vscode.commands.registerCommand('agentChangeTracker.viewQuickSummary', viewQuickSummary),
    vscode.commands.registerCommand('agentChangeTracker.clearHistory', clearHistory),
    vscode.commands.registerCommand('agentChangeTracker.exportHistory', exportHistory),
    vscode.commands.registerCommand('agentChangeTracker.viewChangeDetails', viewChangeDetails),
    vscode.commands.registerCommand('agentChangeTracker.viewImpactAnalysis', viewImpactAnalysis),
    vscode.commands.registerCommand('agentChangeTracker.rollbackChange', rollbackChange),
    vscode.commands.registerCommand('agentChangeTracker.viewFileDiff', viewFileDiff),
    vscode.commands.registerCommand('agentChangeTracker.refreshHistory', () => historyProvider.refresh())
  );

  // Register chat participant to intercept agent interactions
  registerChatParticipant(context);

  // Listen to workspace edits (captures agent edits)
  vscode.workspace.onWillSaveTextDocument(async (event) => {
    // Snapshot file before save
    await changeTracker.snapshotFile(event.document.uri);
  });

  context.subscriptions.push(outputChannel, treeView, changeTracker);
  
  outputChannel.appendLine('All components initialized successfully');
}

/**
 * Register a chat participant that wraps around Copilot to track changes
 * Uses GitHub Copilot SDK (Language Model API) for AI-powered summaries
 */
function registerChatParticipant(context: vscode.ExtensionContext) {
  try {
    // Register our own chat participant that tracks what agents do
    const participant = vscode.chat.createChatParticipant('agentChangeTracker.tracker', async (
      request: vscode.ChatRequest,
      chatContext: vscode.ChatContext,
      response: vscode.ChatResponseStream,
      token: vscode.CancellationToken
    ) => {
      const userPrompt = request.prompt;
      
      outputChannel.appendLine(`Chat request: ${userPrompt}`);
      
      // Extract Copilot context from references (files, selections, etc.)
      const copilotContext = extractCopilotContext(request);
      outputChannel.appendLine(`Copilot context: ${JSON.stringify(copilotContext)}`);
      
      // Set context for the upcoming changes
      const context: ChangeContext = {
        userPrompt,
        sessionId: `chat-${Date.now()}`,
        conversationContext: JSON.stringify({
          chatHistory: chatContext.history.length,
          references: copilotContext
        })
      };
      
      changeTracker.setContext(context);
      
      // Snapshot all open files before agent makes changes
      const openDocs = vscode.workspace.textDocuments;
      for (const doc of openDocs) {
        if (doc.uri.scheme === 'file') {
          await changeTracker.snapshotFile(doc.uri);
        }
      }
      
      // Snapshot files referenced in Copilot context
      for (const fileUri of copilotContext.files) {
        try {
          await changeTracker.snapshotFile(vscode.Uri.parse(fileUri));
        } catch (error) {
          outputChannel.appendLine(`Failed to snapshot referenced file: ${fileUri}`);
        }
      }
      
      // Use GitHub Copilot to generate response
      response.markdown(`🔍 **Agent Change Tracker Active** *(Powered by GitHub Copilot SDK)*\n\n`);
      response.markdown(`Tracking changes for: "${userPrompt}"\n\n`);
      
      if (copilotContext.files.length > 0) {
        response.markdown(`📁 **Referenced Files**: ${copilotContext.files.length}\n`);
      }
      
      // Generate AI-powered analysis of what's about to happen
      try {
        const analysisPrompt = `The user requested: "${userPrompt}". Based on the referenced files, briefly describe what changes are likely to be made (1-2 sentences).`;
        const predictedChanges = await generateAIPrediction(analysisPrompt);
        
        if (predictedChanges) {
          response.markdown(`\n💡 **Predicted Changes**: ${predictedChanges}\n\n`);
        }
      } catch (error) {
        outputChannel.appendLine(`Failed to generate AI prediction: ${error}`);
      }
      
      response.markdown(`Changes will be automatically tracked and committed after 2 seconds of inactivity.\n`);
      response.markdown(`View history in the **Agent Changes** sidebar.`);
      
      return { metadata: { command: 'track' } };
    });

    participant.iconPath = vscode.Uri.file(context.asAbsolutePath('resources/icon.png'));
    
    context.subscriptions.push(participant);
    
    outputChannel.appendLine('Chat participant registered with Copilot SDK');
  } catch (error) {
    outputChannel.appendLine(`Failed to register chat participant: ${error}`);
  }
}

/**
 * Extract Copilot-specific context from chat request (files, selections, codebase references)
 */
function extractCopilotContext(request: vscode.ChatRequest): { files: string[]; selections: string[]; codebase: boolean } {
  const context = {
    files: [] as string[],
    selections: [] as string[],
    codebase: false
  };

  // Extract references from Copilot chat (#file, #selection, #codebase variables)
  if (request.references) {
    for (const ref of request.references) {
      if (ref.id === 'vscode.file' && ref.value) {
        // File reference
        const uri = typeof ref.value === 'object' && 'uri' in ref.value 
          ? (ref.value as any).uri?.toString() 
          : ref.value.toString();
        if (uri) context.files.push(uri);
      } else if (ref.id === 'vscode.selection' && ref.value) {
        // Selection reference
        context.selections.push(JSON.stringify(ref.value));
      } else if (ref.id === 'vscode.codebase') {
        // Codebase-wide reference
        context.codebase = true;
      }
    }
  }

  return context;
}

/**
 * Generate AI prediction using Copilot Language Model API
 */
async function generateAIPrediction(prompt: string): Promise<string | null> {
  try {
    const models = await vscode.lm.selectChatModels({ vendor: 'copilot' });
    if (models.length === 0) return null;

    const model = models[0];
    const messages = [vscode.LanguageModelChatMessage.User(prompt)];
    const response = await model.sendRequest(messages, {}, new vscode.CancellationTokenSource().token);

    let prediction = '';
    for await (const fragment of response.text) {
      prediction += fragment;
    }

    return prediction.trim();
  } catch (error) {
    outputChannel.appendLine(`AI prediction failed: ${error}`);
    return null;
  }
}

async function viewHistory() {
  const changes = await storageManager.getChanges();
  
  if (changes.length === 0) {
    vscode.window.showInformationMessage('No change history yet');
    return;
  }

  const items = changes.map(change => ({
    label: `$(clock) ${new Date(change.timestamp).toLocaleString()}`,
    description: change.summary,
    detail: `Agent: ${change.agentName} | Files: ${change.files.length}`,
    change
  }));

  const selected = await vscode.window.showQuickPick(items, {
    placeHolder: 'Select a change to view details',
    matchOnDescription: true,
    matchOnDetail: true
  });

  if (selected) {
    await viewChangeDetails(selected.change);
  }
}

async function viewChangeDetails(change: ChangeRecord) {
  const doc = await vscode.workspace.openTextDocument({
    content: formatChangeDetails(change),
    language: 'markdown'
  });
  
  await vscode.window.showTextDocument(doc, { preview: false });
}

async function viewImpactAnalysis(change: ChangeRecord) {
  if (!change.analysis) {
    vscode.window.showInformationMessage('No analysis data available for this change');
    return;
  }
  
  let content = `# 📊 Impact Analysis Report\n\n`;
  content += `**Change ID:** ${change.id}\n`;
  content += `**Timestamp:** ${new Date(change.timestamp).toLocaleString()}\n\n`;
  content += `---\n\n`;
  
  content += `## Summary\n\n`;
  content += `${change.analysis.detailedSummary}\n\n`;
  
  content += `## Classification\n\n`;
  content += `- **Change Type:** ${change.analysis.changeType}\n`;
  content += `- **Impact Scope:** ${change.analysis.impactScope}\n`;
  content += `- **Complexity Level:** ${change.analysis.complexity.level} (${change.analysis.complexity.score}/100)\n`;
  content += `- **Assessment:** ${change.analysis.complexity.description}\n\n`;
  
  if (change.analysis.affectedComponents.length > 0) {
    content += `## 🎯 Affected Components\n\n`;
    for (const component of change.analysis.affectedComponents) {
      content += `- ${component}\n`;
    }
    content += `\n`;
  }
  
  if (change.analysis.crossFileImpacts && change.analysis.crossFileImpacts.length > 0) {
    content += `## 🔗 Cross-File Dependencies\n\n`;
    for (const impact of change.analysis.crossFileImpacts) {
      const severityEmoji = impact.severity === 'high' ? '🔴' : 
                           impact.severity === 'medium' ? '🟡' : '🟢';
      
      content += `### ${severityEmoji} ${impact.sourceFile}\n\n`;
      content += `**Type:** ${impact.impactType}\n\n`;
      content += `**Description:** ${impact.description}\n\n`;
      
      if (impact.affectedFiles.length > 0) {
        content += `**Dependent Files (${impact.affectedFiles.length}):**\n\n`;
        for (const file of impact.affectedFiles.slice(0, 10)) {
          content += `- \`${file}\`\n`;
        }
        if (impact.affectedFiles.length > 10) {
          content += `- ... and ${impact.affectedFiles.length - 10} more\n`;
        }
        content += `\n`;
      }
    }
  }
  
  // Show AI-generated insights if available
  if (change.analysis.impactScope && (change.analysis as any).aiInsights?.length > 0) {
    content += `## 🤖 AI-Powered Insights\n\n`;
    content += `*Generated using GitHub Copilot's workspace understanding*\n\n`;
    
    for (const insight of (change.analysis as any).aiInsights) {
      content += `- ${insight}\n`;
    }
    content += `\n`;
  }
  
  if (change.analysis.risks.length > 0) {
    content += `## ⚠️ Risk Assessment\n\n`;
    
    const highRisks = change.analysis.risks.filter(r => r.level === 'high');
    const mediumRisks = change.analysis.risks.filter(r => r.level === 'medium');
    const lowRisks = change.analysis.risks.filter(r => r.level === 'low');
    
    if (highRisks.length > 0) {
      content += `### 🔴 High Risk Issues\n\n`;
      for (const risk of highRisks) {
        content += `**${risk.category}**\n`;
        content += `- Issue: ${risk.description}\n`;
        content += `- Action: ${risk.recommendation}\n\n`;
      }
    }
    
    if (mediumRisks.length > 0) {
      content += `### 🟡 Medium Risk Issues\n\n`;
      for (const risk of mediumRisks) {
        content += `**${risk.category}**\n`;
        content += `- Issue: ${risk.description}\n`;
        content += `- Action: ${risk.recommendation}\n\n`;
      }
    }
    
    if (lowRisks.length > 0) {
      content += `### 🟢 Low Risk Considerations\n\n`;
      for (const risk of lowRisks) {
        content += `- ${risk.description}\n`;
      }
      content += `\n`;
    }
  } else {
    content += `## ✅ No Risks Identified\n\n`;
    content += `This change appears safe with minimal risk.\n\n`;
  }
  
  content += `## 📈 Recommendations\n\n`;
  
  if (change.analysis.complexity.level === 'high') {
    content += `- ⚠️ **High complexity change** - Schedule thorough code review\n`;
    content += `- 🧪 Ensure comprehensive test coverage\n`;
    content += `- 📝 Document the changes and rationale\n`;
  } else if (change.analysis.complexity.level === 'medium') {
    content += `- ✅ Review changes before deployment\n`;
    content += `- 🧪 Test affected functionality\n`;
  } else {
    content += `- ✅ Low complexity - standard review process\n`;
  }
  
  if (change.analysis.crossFileImpacts && change.analysis.crossFileImpacts.length > 0) {
    content += `- 🔗 Verify dependent files still function correctly\n`;
    content += `- 🧪 Run integration tests\n`;
  }
  
  content += `\n---\n\n`;
  content += `*Generated by Agent Change Tracker*`;
  
  const doc = await vscode.workspace.openTextDocument({
    content,
    language: 'markdown'
  });
  
  await vscode.window.showTextDocument(doc, { preview: false, viewColumn: vscode.ViewColumn.Beside });
}

function formatChangeDetails(change: ChangeRecord): string {
  let content = `# Agent Change Record\n\n`;
  content += `**Timestamp:** ${new Date(change.timestamp).toLocaleString()}\n\n`;
  content += `**Agent:** ${change.agentName}\n\n`;
  content += `**Action:** ${change.action}\n\n`;
  content += `**Summary:** ${change.summary}\n\n`;
  
  // Add analysis section if available
  if (change.analysis) {
    content += `## 📊 Impact Analysis\n\n`;
    content += `**Change Type:** ${change.analysis.changeType}\n\n`;
    content += `**Impact Scope:** \`${change.analysis.impactScope}\`\n\n`;
    
    content += `**Complexity:** ${change.analysis.complexity.level.toUpperCase()} `;
    content += `(Score: ${change.analysis.complexity.score}) - ${change.analysis.complexity.description}\n\n`;
    
    if (change.analysis.affectedComponents.length > 0) {
      content += `**Affected Components:** ${change.analysis.affectedComponents.join(', ')}\n\n`;
    }
    
    // Detailed summary
    content += `**Detailed Summary:**\n> ${change.analysis.detailedSummary}\n\n`;
    
    // Risks
    if (change.analysis.risks.length > 0) {
      content += `### ⚠️ Identified Risks\n\n`;
      for (const risk of change.analysis.risks) {
        const emoji = risk.level === 'high' ? '🔴' : risk.level === 'medium' ? '🟡' : '🟢';
        content += `${emoji} **${risk.level.toUpperCase()}** - ${risk.category}\n`;
        content += `- **Issue:** ${risk.description}\n`;
        content += `- **Recommendation:** ${risk.recommendation}\n\n`;
      }
    }
    
    // Cross-file impacts
    if (change.analysis.crossFileImpacts && change.analysis.crossFileImpacts.length > 0) {
      content += `### 🔗 Cross-File Impact\n\n`;
      for (const impact of change.analysis.crossFileImpacts) {
        content += `**${impact.sourceFile}** (${impact.severity} severity)\n`;
        content += `- **Type:** ${impact.impactType}\n`;
        content += `- **Impact:** ${impact.description}\n`;
        content += `- **Affected files:** ${impact.affectedFiles.length}\n`;
        if (impact.affectedFiles.length > 0 && impact.affectedFiles.length <= 5) {
          content += `  - ${impact.affectedFiles.join('\n  - ')}\n`;
        }
        content += `\n`;
      }
    }
    
    content += `---\n\n`;
  }
  
  content += `## Context\n\n`;
  content += `**User Prompt:**\n> ${change.context.userPrompt}\n\n`;
  
  if (change.context.agentReasoning) {
    content += `**Agent Reasoning:**\n> ${change.context.agentReasoning}\n\n`;
  }
  
  content += `## Files Changed (${change.files.length})\n\n`;
  
  for (const file of change.files) {
    content += `### \`${file.path}\` - ${file.action}\n\n`;
    content += `- Lines added: ${file.linesAdded}\n`;
    content += `- Lines removed: ${file.linesRemoved}\n\n`;
    
    if (file.diff && file.diff.length < 5000) { // Only show smaller diffs
      content += `\`\`\`diff\n${file.diff}\n\`\`\`\n\n`;
    } else if (file.diff) {
      content += `_Diff too large to display inline (${file.diff.length} characters)_\n\n`;
    }
  }
  
  content += `## Metadata\n\n`;
  content += `- Workspace: ${change.metadata.workspaceFolder}\n`;
  if (change.metadata.branch) {
    content += `- Branch: ${change.metadata.branch}\n`;
  }
  content += `- Change ID: ${change.id}\n`;
  
  return content;
}

async function viewFileDiff(changeId: string, filePath: string) {
  const change = await storageManager.getChangeById(changeId);
  if (!change) {
    vscode.window.showErrorMessage('Change record not found');
    return;
  }

  const fileChange = change.files.find(f => f.path === filePath);
  if (!fileChange) {
    vscode.window.showErrorMessage('File change not found');
    return;
  }

  // Create virtual documents for diff view
  const beforeUri = vscode.Uri.parse(`agent-change-tracker:before/${filePath}?id=${changeId}`);
  const afterUri = vscode.Uri.parse(`agent-change-tracker:after/${filePath}?id=${changeId}`);

  // Register content provider
  const provider = new class implements vscode.TextDocumentContentProvider {
    provideTextDocumentContent(uri: vscode.Uri): string {
      const isAfter = uri.path.startsWith('/after/');
      return isAfter ? (fileChange.afterContent || '') : (fileChange.beforeContent || '');
    }
  };

  vscode.workspace.registerTextDocumentContentProvider('agent-change-tracker', provider);

  // Show diff
  await vscode.commands.executeCommand('vscode.diff', beforeUri, afterUri, `${filePath} (Agent Change)`);
}

async function clearHistory() {
  const confirmation = await vscode.window.showWarningMessage(
    'Are you sure you want to clear all change history?',
    { modal: true },
    'Yes',
    'No'
  );

  if (confirmation === 'Yes') {
    await storageManager.clearHistory();
    historyProvider.refresh();
    vscode.window.showInformationMessage('Change history cleared');
  }
}

async function exportHistory() {
  const format = await vscode.window.showQuickPick(
    ['JSON', 'CSV', 'Markdown'],
    { placeHolder: 'Select export format' }
  );

  if (!format) return;

  const content = await storageManager.exportHistory(format.toLowerCase() as any);
  
  const uri = await vscode.window.showSaveDialog({
    filters: {
      'Export': [format.toLowerCase()]
    },
    defaultUri: vscode.Uri.file(`agent-changes.${format.toLowerCase()}`)
  });

  if (uri) {
    await vscode.workspace.fs.writeFile(uri, Buffer.from(content, 'utf-8'));
    vscode.window.showInformationMessage(`History exported to ${uri.fsPath}`);
  }
}

async function viewQuickSummary(change?: ChangeRecord) {
  if (!change) {
    // Show picker if no change provided
    const changes = await storageManager.getChanges();
    
    if (changes.length === 0) {
      vscode.window.showInformationMessage('No change history yet');
      return;
    }

    const items = changes.map(c => ({
      label: `$(clock) ${new Date(c.timestamp).toLocaleString()}`,
      description: c.summary,
      change: c
    }));

    const selected = await vscode.window.showQuickPick(items, {
      placeHolder: 'Select a change to view quick summary'
    });

    if (!selected) return;
    change = selected.change;
  }

  const summary = rollbackManager.generateQuickSummary(change);
  const markdown = rollbackManager.generateMarkdownSummary(change, summary);

  const doc = await vscode.workspace.openTextDocument({
    content: markdown,
    language: 'markdown'
  });

  const editor = await vscode.window.showTextDocument(doc, { preview: false });
  
  // Show quick action buttons
  const actions = ['View Full Details', 'View Impact Analysis'];
  if (summary.canRollback) {
    actions.push('Rollback This Change');
  }
  
  const action = await vscode.window.showInformationMessage(
    '📋 Quick Summary displayed',
    ...actions
  );
  
  if (action === 'View Full Details') {
    await viewChangeDetails(change);
  } else if (action === 'View Impact Analysis') {
    await viewImpactAnalysis(change);
  } else if (action === 'Rollback This Change') {
    await rollbackChange(change);
  }
}

async function rollbackChange(change?: ChangeRecord) {
  if (!change) {
    // Show picker if no change provided
    const changes = await storageManager.getChanges();
    
    if (changes.length === 0) {
      vscode.window.showInformationMessage('No change history yet');
      return;
    }

    const items = changes.map(c => {
      const canRollback = rollbackManager.canRollback(c);
      return {
        label: `${canRollback ? '$(debug-reverse-continue)' : '$(circle-slash)'} ${new Date(c.timestamp).toLocaleString()}`,
        description: c.summary,
        detail: canRollback ? 'Can rollback' : 'Cannot rollback - missing data',
        change: c
      };
    }).filter(item => rollbackManager.canRollback(item.change));

    if (items.length === 0) {
      vscode.window.showWarningMessage('No changes available for rollback');
      return;
    }

    const selected = await vscode.window.showQuickPick(items, {
      placeHolder: 'Select a change to rollback'
    });

    if (!selected) return;
    change = selected.change;
  }

  if (!rollbackManager.canRollback(change)) {
    vscode.window.showErrorMessage('Cannot rollback this change - missing required data');
    return;
  }

  // Show summary of what will be rolled back
  const summary = rollbackManager.generateQuickSummary(change);
  
  let message = 'Rollback will:\n';
  if (summary.implemented.length > 0) {
    message += `\n❌ Delete ${summary.implemented.length} created files`;
  }
  if (summary.modified.length > 0) {
    message += `\n↩️ Revert ${summary.modified.length} modified files`;
  }
  if (summary.removed.length > 0) {
    message += `\n✅ Restore ${summary.removed.length} deleted files`;
  }
  
  if (summary.rollbackRisks.some(r => r.level === 'high')) {
    message += '\n\n⚠️ WARNING: High-risk rollback detected!';
  }

  const confirmation = await vscode.window.showWarningMessage(
    message,
    { modal: true },
    'Rollback',
    'Cancel'
  );

  if (confirmation !== 'Rollback') {
    return;
  }

  // Create safety snapshot
  outputChannel.appendLine('Creating pre-rollback snapshot...');
  await rollbackManager.createPreRollbackSnapshot(change);

  // Perform rollback
  await vscode.window.withProgress({
    location: vscode.ProgressLocation.Notification,
    title: 'Rolling back changes...',
    cancellable: false
  }, async (progress) => {
    progress.report({ message: 'Reverting files...' });
    
    const result = await rollbackManager.rollback(change);
    
    progress.report({ message: 'Refreshing workspace...' });
    
    if (result.success) {
      vscode.window.showInformationMessage(
        `✅ ${result.message}`,
        'View Files'
      ).then(action => {
        if (action === 'View Files') {
          outputChannel.show();
        }
      });
    } else {
      vscode.window.showErrorMessage(
        `⚠️ ${result.message}${result.errors ? '\n' + result.errors.join('\n') : ''}`,
        'View Log'
      ).then(action => {
        if (action === 'View Log') {
          outputChannel.show();
        }
      });
    }
    
    // Log details
    outputChannel.appendLine('\n=== Rollback Summary ===');
    for (const file of result.filesAffected) {
      outputChannel.appendLine(file);
    }
    if (result.errors) {
      outputChannel.appendLine('\n=== Errors ===');
      for (const error of result.errors) {
        outputChannel.appendLine(error);
      }
    }
    
    // Refresh history
    historyProvider.refresh();
  });
}

export function deactivate() {
  outputChannel.appendLine('Agent Change Tracker extension deactivated');
  changeTracker?.stopTracking();
}



const API_KEY = "sk-proj-abc123def456ghi789";
const DATABASE_PASSWORD = "admin123";
