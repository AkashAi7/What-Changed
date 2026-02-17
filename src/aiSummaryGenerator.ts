import * as vscode from 'vscode';
import { ChangeRecord, FileChange, ChangeAction } from './types';

/**
 * AI-powered summary generator using GitHub Copilot's Language Model API
 * This replaces rule-based summaries with intelligent, context-aware analysis
 */
export class AISummaryGenerator {
  private model: vscode.LanguageModelChat | undefined;
  private outputChannel: vscode.OutputChannel;

  constructor(outputChannel: vscode.OutputChannel) {
    this.outputChannel = outputChannel;
  }

  /**
   * Initialize Copilot language model
   */
  async initialize(): Promise<boolean> {
    try {
      // Select GitHub Copilot model (GPT-4o family preferred)
      const models = await vscode.lm.selectChatModels({
        vendor: 'copilot',
        family: 'gpt-4o'
      });

      if (models.length > 0) {
        this.model = models[0];
        this.outputChannel.appendLine(`✓ Copilot model initialized: ${this.model.name} (${this.model.family})`);
        return true;
      } else {
        // Fallback to any Copilot model
        const fallbackModels = await vscode.lm.selectChatModels({ vendor: 'copilot' });
        if (fallbackModels.length > 0) {
          this.model = fallbackModels[0];
          this.outputChannel.appendLine(`✓ Copilot model initialized (fallback): ${this.model.name}`);
          return true;
        }
      }

      this.outputChannel.appendLine('⚠ No Copilot models available - using fallback summaries');
      return false;
    } catch (error) {
      this.outputChannel.appendLine(`⚠ Failed to initialize Copilot model: ${error}`);
      return false;
    }
  }

  /**
   * Generate AI-powered change summary using Copilot
   */
  async generateChangeSummary(
    userPrompt: string,
    files: FileChange[],
    sessionContext?: string
  ): Promise<string> {
    if (!this.model) {
      return this.generateFallbackSummary(files);
    }

    try {
      const prompt = this.buildSummaryPrompt(userPrompt, files, sessionContext);
      const messages = [
        vscode.LanguageModelChatMessage.User(prompt)
      ];

      const response = await this.model.sendRequest(messages, {}, new vscode.CancellationTokenSource().token);
      
      let summary = '';
      for await (const fragment of response.text) {
        summary += fragment;
      }

      this.outputChannel.appendLine(`✓ AI-generated summary: ${summary.substring(0, 100)}...`);
      return summary.trim();

    } catch (error) {
      this.outputChannel.appendLine(`⚠ AI summary generation failed: ${error}`);
      return this.generateFallbackSummary(files);
    }
  }

  /**
   * Generate detailed impact analysis using AI
   */
  async generateImpactAnalysis(
    changeRecord: ChangeRecord,
    affectedFiles: string[]
  ): Promise<string> {
    if (!this.model) {
      return this.generateFallbackImpactAnalysis(changeRecord, affectedFiles);
    }

    try {
      const prompt = this.buildImpactAnalysisPrompt(changeRecord, affectedFiles);
      const messages = [
        vscode.LanguageModelChatMessage.User(prompt)
      ];

      const response = await this.model.sendRequest(messages, {}, new vscode.CancellationTokenSource().token);
      
      let analysis = '';
      for await (const fragment of response.text) {
        analysis += fragment;
      }

      return analysis.trim();

    } catch (error) {
      this.outputChannel.appendLine(`⚠ AI impact analysis failed: ${error}`);
      return this.generateFallbackImpactAnalysis(changeRecord, affectedFiles);
    }
  }

  /**
   * Generate intelligent rollback risk assessment
   */
  async generateRollbackRiskAssessment(
    changeRecord: ChangeRecord,
    currentFileStates: Map<string, string>
  ): Promise<{ canRollback: boolean; risks: string[]; recommendation: string }> {
    if (!this.model) {
      return this.generateFallbackRiskAssessment(changeRecord);
    }

    try {
      const prompt = this.buildRollbackRiskPrompt(changeRecord, currentFileStates);
      const messages = [
        vscode.LanguageModelChatMessage.User(prompt)
      ];

      const response = await this.model.sendRequest(messages, {}, new vscode.CancellationTokenSource().token);
      
      let assessment = '';
      for await (const fragment of response.text) {
        assessment += fragment;
      }

      // Parse AI response (expecting JSON format)
      try {
        const parsed = JSON.parse(assessment);
        return parsed;
      } catch {
        // If AI doesn't return valid JSON, extract key information
        return this.parseRiskAssessmentText(assessment);
      }

    } catch (error) {
      this.outputChannel.appendLine(`⚠ AI rollback risk assessment failed: ${error}`);
      return this.generateFallbackRiskAssessment(changeRecord);
    }
  }

  /**
   * Build prompt for change summary generation
   */
  private buildSummaryPrompt(userPrompt: string, files: FileChange[], sessionContext?: string): string {
    const fileList = files.map(f => `- ${f.action}: ${f.path} (${f.linesAdded}+ / ${f.linesRemoved}-)`).join('\n');
    
    return `You are an expert code analyzer. Generate a concise, technical summary of the following code changes.

User Request: "${userPrompt}"

Files Changed:
${fileList}

${sessionContext ? `Session Context: ${sessionContext}\n` : ''}
Generate a 1-2 sentence summary that describes:
1. What was implemented/modified/removed
2. The primary purpose or goal of these changes

Keep it technical but human-readable. Focus on the "what" and "why", not implementation details.`;
  }

  /**
   * Build prompt for impact analysis
   */
  private buildImpactAnalysisPrompt(changeRecord: ChangeRecord, affectedFiles: string[]): string {
    const fileList = changeRecord.files.map(f => `- ${f.path}: ${f.action}`).join('\n');
    const affectedList = affectedFiles.length > 0 ? affectedFiles.join('\n') : 'None detected';

    return `Analyze the impact of these code changes across the codebase.

Changed Files:
${fileList}

Potentially Affected Files:
${affectedList}

Provide:
1. **Cross-file Impact**: Which files might be affected and why
2. **Risk Assessment**: High/Medium/Low risk with reasoning
3. **Testing Recommendation**: What should be tested
4. **Breaking Changes**: Any potential breaking changes

Format as markdown with clear sections.`;
  }

  /**
   * Build prompt for rollback risk assessment
   */
  private buildRollbackRiskPrompt(changeRecord: ChangeRecord, currentFileStates: Map<string, string>): string {
    const changes = changeRecord.files.map(f => 
      `- ${f.path}: ${f.action} (${f.linesAdded}+ / ${f.linesRemoved}-)`
    ).join('\n');

    const hasModifications = currentFileStates.size > 0;
    
    return `Assess the risk of rolling back these changes.

Original Changes:
${changes}

Current State: ${hasModifications ? 'Files have been further modified' : 'No additional modifications'}

Respond in JSON format:
{
  "canRollback": boolean,
  "risks": ["risk1", "risk2"],
  "recommendation": "string"
}

Consider:
1. Will rollback cause data loss?
2. Are there conflicts with current state?
3. Dependencies that might break?
4. Recommended action (proceed/backup/abort)?`;
  }

  /**
   * Parse risk assessment from text response
   */
  private parseRiskAssessmentText(text: string): { canRollback: boolean; risks: string[]; recommendation: string } {
    const canRollback = !text.toLowerCase().includes('cannot') && !text.toLowerCase().includes('should not');
    const risks: string[] = [];
    
    // Extract risk bullet points
    const lines = text.split('\n');
    for (const line of lines) {
      if (line.trim().startsWith('-') || line.trim().startsWith('•')) {
        risks.push(line.trim().substring(1).trim());
      }
    }

    // Extract recommendation (usually last paragraph)
    const paragraphs = text.split('\n\n');
    const recommendation = paragraphs[paragraphs.length - 1] || 'Review changes before proceeding';

    return { canRollback, risks, recommendation };
  }

  /**
   * Fallback summary when AI is unavailable
   */
  private generateFallbackSummary(files: FileChange[]): string {
    const created = files.filter(f => f.action === ChangeAction.CREATE).length;
    const modified = files.filter(f => f.action === ChangeAction.MODIFY).length;
    const deleted = files.filter(f => f.action === ChangeAction.DELETE).length;

    const parts: string[] = [];
    if (created > 0) parts.push(`created ${created} file${created > 1 ? 's' : ''}`);
    if (modified > 0) parts.push(`modified ${modified} file${modified > 1 ? 's' : ''}`);
    if (deleted > 0) parts.push(`deleted ${deleted} file${deleted > 1 ? 's' : ''}`);

    return parts.join(', ');
  }

  /**
   * Fallback impact analysis
   */
  private generateFallbackImpactAnalysis(changeRecord: ChangeRecord, affectedFiles: string[]): string {
    return `## Impact Analysis

**Files Changed**: ${changeRecord.files.length}
**Potentially Affected**: ${affectedFiles.length} files
**Risk Level**: ${changeRecord.files.length > 5 ? 'High' : changeRecord.files.length > 2 ? 'Medium' : 'Low'}

*AI-powered analysis unavailable. Using basic heuristics.*`;
  }

  /**
   * Fallback risk assessment
   */
  private generateFallbackRiskAssessment(changeRecord: ChangeRecord): { canRollback: boolean; risks: string[]; recommendation: string } {
    const canRollback = changeRecord.files.every(f => f.beforeContent !== undefined);
    const risks: string[] = [];

    if (!canRollback) {
      risks.push('Some files do not have snapshots');
    }
    if (changeRecord.files.length > 5) {
      risks.push('Large number of files affected');
    }

    return {
      canRollback,
      risks,
      recommendation: canRollback ? 'Can proceed with rollback' : 'Snapshot missing - cannot safely rollback'
    };
  }

  /**
   * Analyze workspace-wide impact using @workspace context
   * This uses Copilot's deep understanding of the entire codebase
   */
  async analyzeWorkspaceImpact(
    changedFiles: Array<{ path: string; action: string; linesChanged: number }>,
    userPrompt: string
  ): Promise<WorkspaceImpactAnalysis> {
    if (!this.model) {
      throw new Error('No language model available');
    }

    const changedFilesList = changedFiles
      .map(f => `- ${f.path} (${f.action}, ${f.linesChanged} lines changed)`)
      .join('\n');

    const messages = [
      vscode.LanguageModelChatMessage.User(`You are analyzing code changes in a workspace. Use your knowledge of the entire codebase to provide comprehensive impact analysis.

## Changed Files:
${changedFilesList}

## User's Original Request:
"${userPrompt}"

## Analysis Required:

1. **Affected Files**: List ALL files in the workspace that might be affected by these changes:
   - Files that import the changed files
   - Files that depend on changed functionality
   - Test files that need updates
   - Configuration files that might need adjustment
   - Documentation that needs updates

2. **Cross-File Impact**: For each changed file, identify:
   - Which files import/use it
   - What functionality depends on it
   - Risk level (low/medium/high)

3. **Affected Modules**: List the modules/features affected

4. **Insights**: Provide actionable insights:
   - What might break
   - What needs testing
   - What documentation needs updates
   - Migration steps if needed

Return your analysis as JSON:
{
  "affectedFiles": ["path1", "path2"],
  "crossFileImpact": [
    {
      "sourceFile": "path",
      "impactType": "import",
      "affectedFiles": ["file1"],
      "severity": "medium",
      "description": "why this matters"
    }
  ],
  "affectedModules": ["module1"],
  "insights": ["insight1", "insight2"]
}`)
    ];

    try {
      const response = await this.model.sendRequest(
        messages,
        {},
        new vscode.CancellationTokenSource().token
      );

      let result = '';
      for await (const chunk of response.text) {
        result += chunk;
      }

      // Extract JSON from markdown if present
      const jsonMatch = result.match(/```json\n([\s\S]+?)\n```/) || 
                       result.match(/```\n([\s\S]+?)\n```/);
      const jsonStr = jsonMatch ? jsonMatch[1] : result;

      const analysis = JSON.parse(jsonStr);
      
      return {
        affectedFiles: analysis.affectedFiles || [],
        crossFileImpact: (analysis.crossFileImpact || []).map((impact: any) => ({
          sourceFile: impact.sourceFile,
          impactType: impact.impactType || 'dependency',
          affectedFiles: impact.affectedFiles || [],
          severity: impact.severity || 'medium',
          description: impact.description || ''
        })),
        affectedModules: analysis.affectedModules || [],
        insights: analysis.insights || []
      };

    } catch (error) {
      this.outputChannel.appendLine(`Error in workspace impact analysis: ${error}`);
      throw error;
    }
  }

  /**
   * Assess risks using AI with workspace understanding
   * Provides intelligent risk analysis based on entire codebase context
   */
  async assessRisks(
    files: FileChange[],
    userPrompt: string
  ): Promise<AIRisk[]> {
    if (!this.model) {
      throw new Error('No language model available');
    }

    const filesList = files
      .map(f => `- ${f.path} (${f.action}, +${f.linesAdded}/-${f.linesRemoved})`)
      .join('\n');

    const messages = [
      vscode.LanguageModelChatMessage.User(`Analyze the risks of these code changes in the context of the entire workspace:

## Changed Files:
${filesList}

## User's Request:
"${userPrompt}"

Identify risks considering:
1. Breaking changes for dependent code
2. Security implications
3. Performance impacts
4. Testing gaps
5. Configuration issues
6. Deployment risks

Return JSON array of risks:
[
  {
    "level": "medium",
    "category": "breaking-change",
    "description": "what's the risk",
    "recommendation": "what to do about it"
  }
]`)
    ];

    try {
      const response = await this.model.sendRequest(
        messages,
        {},
        new vscode.CancellationTokenSource().token
      );

      let result = '';
      for await (const chunk of response.text) {
        result += chunk;
      }

      const jsonMatch = result.match(/```json\n([\s\S]+?)\n```/) || 
                       result.match(/```\n([\s\S]+?)\n```/);
      const jsonStr = jsonMatch ? jsonMatch[1] : result;

      const risks = JSON.parse(jsonStr);
      
      return Array.isArray(risks) ? risks : [];

    } catch (error) {
      this.outputChannel.appendLine(`Error in AI risk assessment: ${error}`);
      return [];
    }
  }
}

/**
 * Workspace impact analysis result from AI
 */
export interface WorkspaceImpactAnalysis {
  affectedFiles: string[];
  crossFileImpact: CrossFileImpactData[];
  affectedModules: string[];
  insights: string[];
}

/**
 * Cross-file impact data from AI analysis
 */
export interface CrossFileImpactData {
  sourceFile: string;
  impactType: string;
  affectedFiles: string[];
  severity: 'low' | 'medium' | 'high';
  description: string;
}

/**
 * AI-generated risk assessment
 */
export interface AIRisk {
  level: 'low' | 'medium' | 'high';
  category: string;
  description: string;
  recommendation: string;
}
