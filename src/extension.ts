import * as vscode from 'vscode';
import { VSCodeStorageManager } from './storage';
import { AgentChangeTracker } from './changeTracker';
import { ChangeHistoryProvider } from './treeView';
import { ChangeRecord, ChangeContext } from './types';

let storageManager: VSCodeStorageManager;
let changeTracker: AgentChangeTracker;
let historyProvider: ChangeHistoryProvider;
let outputChannel: vscode.OutputChannel;

export function activate(context: vscode.ExtensionContext) {
  outputChannel = vscode.window.createOutputChannel('Agent Change Tracker');
  outputChannel.appendLine('Agent Change Tracker extension activated');

  // Initialize storage and tracker
  storageManager = new VSCodeStorageManager(context, false);
  changeTracker = new AgentChangeTracker(storageManager, outputChannel);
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
    vscode.commands.registerCommand('agentChangeTracker.clearHistory', clearHistory),
    vscode.commands.registerCommand('agentChangeTracker.exportHistory', exportHistory),
    vscode.commands.registerCommand('agentChangeTracker.viewChangeDetails', viewChangeDetails),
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
      
      // Set context for the upcoming changes
      const context: ChangeContext = {
        userPrompt,
        sessionId: `chat-${Date.now()}`,
        conversationContext: JSON.stringify(chatContext)
      };
      
      changeTracker.setContext(context);
      
      // Snapshot all open files before agent makes changes
      const openDocs = vscode.workspace.textDocuments;
      for (const doc of openDocs) {
        if (doc.uri.scheme === 'file') {
          await changeTracker.snapshotFile(doc.uri);
        }
      }
      
      // Forward to Copilot or handle ourselves
      response.markdown(`🔍 **Agent Change Tracker Active**\n\nTracking changes for: "${userPrompt}"\n\n`);
      
      // Note: In practice, we'd want to monitor what Copilot does
      // For now, we just track file system changes
      
      return { metadata: { command: 'track' } };
    });

    participant.iconPath = vscode.Uri.file(context.asAbsolutePath('resources/icon.png'));
    
    context.subscriptions.push(participant);
    
    outputChannel.appendLine('Chat participant registered');
  } catch (error) {
    outputChannel.appendLine(`Failed to register chat participant: ${error}`);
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

function formatChangeDetails(change: ChangeRecord): string {
  let content = `# Agent Change Record\n\n`;
  content += `**Timestamp:** ${new Date(change.timestamp).toLocaleString()}\n\n`;
  content += `**Agent:** ${change.agentName}\n\n`;
  content += `**Action:** ${change.action}\n\n`;
  content += `**Summary:** ${change.summary}\n\n`;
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
    
    if (file.diff) {
      content += `\`\`\`diff\n${file.diff}\n\`\`\`\n\n`;
    }
  }
  
  content += `## Metadata\n\n`;
  content += `- Workspace: ${change.metadata.workspaceFolder}\n`;
  if (change.metadata.branch) {
    content += `- Branch: ${change.metadata.branch}\n`;
  }
  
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

export function deactivate() {
  outputChannel.appendLine('Agent Change Tracker extension deactivated');
  changeTracker?.stopTracking();
}
