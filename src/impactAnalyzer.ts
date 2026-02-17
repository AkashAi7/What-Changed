import * as vscode from 'vscode';
import * as path from 'path';
import { ChangeRecord, FileChange, ChangeAction } from './types';
import { AISummaryGenerator } from './aiSummaryGenerator';

/**
 * Analyzes changes and provides intelligent summaries and impact analysis
 * Now enhanced with AI-powered workspace-wide analysis using GitHub Copilot SDK
 */
export class ChangeImpactAnalyzer {
  constructor(
    private outputChannel: vscode.OutputChannel,
    private aiGenerator?: AISummaryGenerator
  ) {}

  /**
   * Generate comprehensive change summary with impact analysis
   * Uses AI for deep workspace understanding when available
   */
  async analyzeChange(record: ChangeRecord): Promise<ChangeAnalysis> {
    const summary = this.generateDetailedSummary(record);
    
    // Use AI for deep workspace analysis if available
    const impact = this.aiGenerator 
      ? await this.analyzeImpactWithAI(record)
      : await this.analyzeImpact(record);
    
    const risks = this.aiGenerator
      ? await this.identifyRisksWithAI(record)
      : this.identifyRisks(record);
      
    const affectedComponents = this.identifyAffectedComponents(record);
    
    return {
      summary,
      impact,
      risks,
      affectedComponents,
      complexity: this.calculateComplexity(record),
      changeType: this.classifyChangeType(record)
    };
  }

  /**
   * Generate detailed natural language summary
   */
  private generateDetailedSummary(record: ChangeRecord): string {
    const files = record.files;
    const totalLinesAdded = files.reduce((sum, f) => sum + f.linesAdded, 0);
    const totalLinesRemoved = files.reduce((sum, f) => sum + f.linesRemoved, 0);
    
    const filesByAction = this.groupFilesByAction(files);
    const parts: string[] = [];
    
    // Action breakdown
    if (filesByAction.create.length > 0) {
      parts.push(`Created ${filesByAction.create.length} new ${this.pluralize('file', filesByAction.create.length)}`);
    }
    if (filesByAction.modify.length > 0) {
      parts.push(`Modified ${filesByAction.modify.length} existing ${this.pluralize('file', filesByAction.modify.length)}`);
    }
    if (filesByAction.delete.length > 0) {
      parts.push(`Deleted ${filesByAction.delete.length} ${this.pluralize('file', filesByAction.delete.length)}`);
    }
    if (filesByAction.refactor.length > 0) {
      parts.push(`Refactored ${filesByAction.refactor.length} ${this.pluralize('file', filesByAction.refactor.length)}`);
    }
    
    let summary = parts.join(', ') + '. ';
    
    // Code change metrics
    if (totalLinesAdded > 0 || totalLinesRemoved > 0) {
      summary += `Net change: +${totalLinesAdded}/-${totalLinesRemoved} lines. `;
    }
    
    // File type analysis
    const fileTypes = this.analyzeFileTypes(files);
    if (fileTypes.length > 0) {
      summary += `Affected file types: ${fileTypes.join(', ')}.`;
    }
    
    return summary;
  }

  /**
   * Analyze impact across project files and components
   */
  private async analyzeImpact(record: ChangeRecord): Promise<ImpactAnalysis> {
    const affectedPaths = record.files.map(f => f.path);
    const directoryImpact = this.analyzeDirectoryImpact(affectedPaths);
    const crossFileImpact = await this.analyzeCrossFileImpact(record);
    const moduleImpact = this.analyzeModuleImpact(affectedPaths);
    
    return {
      scope: this.determineImpactScope(record),
      affectedDirectories: directoryImpact,
      crossFileReferences: crossFileImpact,
      affectedModules: moduleImpact,
      potentiallyAffectedFiles: await this.findPotentiallyAffectedFiles(record)
    };
  }

  /**
   * Use Copilot to analyze impact across entire workspace
   * Provides comprehensive analysis using AI's understanding of the codebase
   */
  private async analyzeImpactWithAI(record: ChangeRecord): Promise<ImpactAnalysis> {
    if (!this.aiGenerator) {
      return this.analyzeImpact(record);
    }

    try {
      this.outputChannel.appendLine('🤖 Using Copilot to analyze workspace impact...');

      // Build context about changed files
      const changedFiles = record.files.map(f => ({
        path: f.path,
        action: f.action.toString(),
        linesChanged: f.linesAdded + f.linesRemoved
      }));

      // Ask Copilot to analyze using @workspace context
      const workspaceAnalysis = await this.aiGenerator.analyzeWorkspaceImpact(
        changedFiles,
        record.context.userPrompt
      );

      this.outputChannel.appendLine(`✓ AI analysis complete: ${workspaceAnalysis.affectedFiles.length} files affected`);

      return {
        scope: this.determineImpactScope(record),
        affectedDirectories: this.analyzeDirectoryImpact(record.files.map(f => f.path)),
        crossFileReferences: workspaceAnalysis.crossFileImpact.map(impact => ({
          sourceFile: impact.sourceFile,
          impactType: impact.impactType as 'deletion' | 'api-change' | 'rename',
          affectedFiles: impact.affectedFiles,
          severity: impact.severity,
          description: impact.description
        })),
        affectedModules: workspaceAnalysis.affectedModules,
        potentiallyAffectedFiles: workspaceAnalysis.affectedFiles,
        aiInsights: workspaceAnalysis.insights
      };

    } catch (error) {
      this.outputChannel.appendLine(`⚠️ AI analysis failed, falling back: ${error}`);
      return this.analyzeImpact(record);
    }
  }

  /**
   * Use Copilot to identify risks with workspace context
   * Provides intelligent risk assessment based on entire codebase
   */
  private async identifyRisksWithAI(record: ChangeRecord): Promise<Risk[]> {
    if (!this.aiGenerator) {
      return this.identifyRisks(record);
    }

    try {
      this.outputChannel.appendLine('🤖 Using Copilot to assess risks...');

      const aiRisks = await this.aiGenerator.assessRisks(
        record.files,
        record.context.userPrompt
      );

      // Convert AI risks to our Risk format and combine with rule-based risks
      const convertedAIRisks: Risk[] = aiRisks.map(risk => ({
        level: risk.level,
        category: risk.category as 'complexity' | 'breaking-change' | 'configuration' | 'scope' | 'security',
        description: risk.description,
        recommendation: risk.recommendation
      }));

      // Combine AI risks with rule-based risks, removing duplicates
      const basicRisks = this.identifyRisks(record);
      const allRisks = [...convertedAIRisks, ...basicRisks];
      
      // Deduplicate based on description
      const uniqueRisks = allRisks.filter((risk, index, self) =>
        index === self.findIndex((r) => r.description === risk.description)
      );

      this.outputChannel.appendLine(`✓ AI risk assessment: ${convertedAIRisks.length} AI risks, ${basicRisks.length} rule-based risks`);

      return uniqueRisks;

    } catch (error) {
      this.outputChannel.appendLine(`⚠️ AI risk assessment failed: ${error}`);
      return this.identifyRisks(record);
    }
  }

  /**
   * Analyze cross-file impact (imports, dependencies)
   */
  private async analyzeCrossFileImpact(record: ChangeRecord): Promise<CrossFileImpact[]> {
    const impacts: CrossFileImpact[] = [];
    
    for (const file of record.files) {
      if (file.action === ChangeAction.DELETE) {
        // Find files that might import the deleted file
        const importers = await this.findImporters(file.path);
        if (importers.length > 0) {
          impacts.push({
            sourceFile: file.path,
            impactType: 'deletion',
            affectedFiles: importers,
            severity: 'high',
            description: `${importers.length} files may have broken imports`
          });
        }
      } else if (file.action === ChangeAction.MODIFY) {
        // Check if exports changed
        const exportChanges = this.detectExportChanges(file);
        if (exportChanges) {
          const importers = await this.findImporters(file.path);
          if (importers.length > 0) {
            impacts.push({
              sourceFile: file.path,
              impactType: 'api-change',
              affectedFiles: importers,
              severity: 'medium',
              description: `API changes may affect ${importers.length} dependent files`
            });
          }
        }
      }
    }
    
    return impacts;
  }

  /**
   * Find files that import the given file
   */
  private async findImporters(filePath: string): Promise<string[]> {
    const importers: string[] = [];
    const fileName = path.basename(filePath, path.extname(filePath));
    const searchPatterns = [
      `import.*from.*['"].*${fileName}`,
      `require\\(['"].*${fileName}`,
      `import.*['"].*${fileName}`
    ];
    
    try {
      // Search workspace for imports
      for (const pattern of searchPatterns) {
        const files = await vscode.workspace.findFiles('**/*.{ts,tsx,js,jsx,mjs,cjs}', '**/node_modules/**', 100);
        
        for (const file of files) {
          if (file.fsPath === filePath) continue;
          
          try {
            const content = await vscode.workspace.fs.readFile(file);
            const text = Buffer.from(content).toString('utf-8');
            const regex = new RegExp(pattern, 'i');
            
            if (regex.test(text)) {
              const relativePath = vscode.workspace.asRelativePath(file);
              if (!importers.includes(relativePath)) {
                importers.push(relativePath);
              }
            }
          } catch {
            // Skip files we can't read
          }
        }
      }
    } catch (error) {
      this.outputChannel.appendLine(`Error finding importers: ${error}`);
    }
    
    return importers;
  }

  /**
   * Detect if function/class exports changed
   */
  private detectExportChanges(file: FileChange): boolean {
    if (!file.beforeContent || !file.afterContent) return false;
    
    const exportPattern = /export\s+(default|const|function|class|interface|type)\s+(\w+)/g;
    
    const beforeExports = new Set<string>();
    const afterExports = new Set<string>();
    
    let match;
    while ((match = exportPattern.exec(file.beforeContent)) !== null) {
      beforeExports.add(match[2]);
    }
    
    while ((match = exportPattern.exec(file.afterContent)) !== null) {
      afterExports.add(match[2]);
    }
    
    // Check if exports were added, removed, or changed
    const exportsDiff = beforeExports.size !== afterExports.size ||
      [...beforeExports].some(exp => !afterExports.has(exp));
    
    return exportsDiff;
  }

  /**
   * Identify potential risks in the changes
   */
  private identifyRisks(record: ChangeRecord): Risk[] {
    const risks: Risk[] = [];
    
    // Large change risk
    const totalLines = record.files.reduce((sum, f) => sum + f.linesAdded + f.linesRemoved, 0);
    if (totalLines > 500) {
      risks.push({
        level: 'high',
        category: 'complexity',
        description: `Very large change (${totalLines} lines total)`,
        recommendation: 'Consider breaking into smaller changes and thorough testing'
      });
    } else if (totalLines > 200) {
      risks.push({
        level: 'medium',
        category: 'complexity',
        description: `Large change (${totalLines} lines)`,
        recommendation: 'Ensure comprehensive testing coverage'
      });
    }
    
    // Deletion risk
    const deletions = record.files.filter(f => f.action === ChangeAction.DELETE);
    if (deletions.length > 0) {
      risks.push({
        level: 'medium',
        category: 'breaking-change',
        description: `${deletions.length} files deleted`,
        recommendation: 'Verify no other files depend on deleted files'
      });
    }
    
    // Config file changes
    const configFiles = record.files.filter(f => 
      f.path.includes('package.json') || 
      f.path.includes('tsconfig') ||
      f.path.includes('.env') ||
      f.path.includes('config')
    );
    if (configFiles.length > 0) {
      risks.push({
        level: 'medium',
        category: 'configuration',
        description: 'Configuration files modified',
        recommendation: 'Test application startup and functionality'
      });
    }
    
    // Multiple module changes
    const affectedModules = this.analyzeModuleImpact(record.files.map(f => f.path));
    if (affectedModules.length > 5) {
      risks.push({
        level: 'medium',
        category: 'scope',
        description: `Changes span ${affectedModules.length} different modules`,
        recommendation: 'Verify integration between affected modules'
      });
    }
    
    return risks;
  }

  /**
   * Identify affected components/modules
   */
  private identifyAffectedComponents(record: ChangeRecord): string[] {
    const components = new Set<string>();
    
    for (const file of record.files) {
      const parts = file.path.split(/[/\\]/);
      
      // Extract meaningful component names from path
      for (const part of parts) {
        if (part && 
            part !== 'src' && 
            part !== 'lib' && 
            part !== 'dist' &&
            !part.includes('.')) {
          components.add(part);
        }
      }
      
      // Extract from filename (e.g., UserService.ts -> User)
      const fileName = path.basename(file.path, path.extname(file.path));
      if (fileName) {
        // Extract component name from PascalCase/camelCase
        const componentName = fileName.replace(/Service|Controller|Component|Handler|Manager|Utils?|Helper/gi, '');
        if (componentName.length > 2) {
          components.add(componentName);
        }
      }
    }
    
    return Array.from(components);
  }

  /**
   * Calculate change complexity score
   */
  private calculateComplexity(record: ChangeRecord): ComplexityScore {
    const totalFiles = record.files.length;
    const totalLines = record.files.reduce((sum, f) => sum + f.linesAdded + f.linesRemoved, 0);
    const directories = new Set(record.files.map(f => path.dirname(f.path))).size;
    
    let score = 0;
    score += totalFiles * 2;
    score += totalLines * 0.1;
    score += directories * 5;
    
    let level: 'low' | 'medium' | 'high';
    let description: string;
    
    if (score < 20) {
      level = 'low';
      description = 'Simple change, low risk';
    } else if (score < 100) {
      level = 'medium';
      description = 'Moderate complexity, review recommended';
    } else {
      level = 'high';
      description = 'High complexity, thorough review required';
    }
    
    return { score: Math.round(score), level, description };
  }

  /**
   * Classify the type of change
   */
  private classifyChangeType(record: ChangeRecord): string {
    const prompt = record.context.userPrompt.toLowerCase();
    
    if (prompt.includes('fix') || prompt.includes('bug')) return 'Bug Fix';
    if (prompt.includes('feature') || prompt.includes('add')) return 'Feature Addition';
    if (prompt.includes('refactor') || prompt.includes('clean')) return 'Refactoring';
    if (prompt.includes('test')) return 'Testing';
    if (prompt.includes('doc') || prompt.includes('comment')) return 'Documentation';
    if (prompt.includes('style') || prompt.includes('format')) return 'Styling';
    if (prompt.includes('perf') || prompt.includes('optimize')) return 'Performance';
    if (prompt.includes('security')) return 'Security';
    
    // Analyze file changes
    if (record.files.every(f => f.action === ChangeAction.CREATE)) return 'New Code';
    if (record.files.some(f => f.action === ChangeAction.DELETE)) return 'Code Removal';
    
    return 'Code Modification';
  }

  // Helper methods
  
  private groupFilesByAction(files: FileChange[]) {
    return {
      create: files.filter(f => f.action === ChangeAction.CREATE),
      modify: files.filter(f => f.action === ChangeAction.MODIFY),
      delete: files.filter(f => f.action === ChangeAction.DELETE),
      refactor: files.filter(f => f.action === ChangeAction.REFACTOR),
      rename: files.filter(f => f.action === ChangeAction.RENAME)
    };
  }

  private analyzeFileTypes(files: FileChange[]): string[] {
    const types = new Map<string, number>();
    
    for (const file of files) {
      const ext = path.extname(file.path).toLowerCase();
      const type = this.getFileTypeLabel(ext);
      types.set(type, (types.get(type) || 0) + 1);
    }
    
    return Array.from(types.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([type, count]) => count > 1 ? `${type} (${count})` : type);
  }

  private getFileTypeLabel(ext: string): string {
    const typeMap: { [key: string]: string } = {
      '.ts': 'TypeScript',
      '.tsx': 'TypeScript React',
      '.js': 'JavaScript',
      '.jsx': 'JavaScript React',
      '.py': 'Python',
      '.java': 'Java',
      '.cs': 'C#',
      '.json': 'JSON Config',
      '.md': 'Markdown',
      '.css': 'Styles',
      '.scss': 'Styles',
      '.html': 'HTML',
      '.yml': 'YAML Config',
      '.yaml': 'YAML Config'
    };
    
    return typeMap[ext] || ext.substring(1).toUpperCase();
  }

  private analyzeDirectoryImpact(paths: string[]): DirectoryImpact[] {
    const dirMap = new Map<string, string[]>();
    
    for (const filePath of paths) {
      const dir = path.dirname(filePath);
      if (!dirMap.has(dir)) {
        dirMap.set(dir, []);
      }
      dirMap.get(dir)!.push(path.basename(filePath));
    }
    
    return Array.from(dirMap.entries()).map(([dir, files]) => ({
      directory: dir,
      filesAffected: files.length,
      files
    }));
  }

  private analyzeModuleImpact(paths: string[]): string[] {
    const modules = new Set<string>();
    
    for (const filePath of paths) {
      const parts = filePath.split(/[/\\]/);
      if (parts.length > 1) {
        // First meaningful directory is usually the module
        const module = parts.find(p => p && p !== 'src' && p !== 'lib');
        if (module) {
          modules.add(module);
        }
      }
    }
    
    return Array.from(modules);
  }

  private determineImpactScope(record: ChangeRecord): 'isolated' | 'component' | 'module' | 'project' {
    const fileCount = record.files.length;
    const dirCount = new Set(record.files.map(f => path.dirname(f.path))).size;
    
    if (fileCount === 1 && dirCount === 1) return 'isolated';
    if (fileCount <= 3 && dirCount <= 2) return 'component';
    if (dirCount <= 5) return 'module';
    return 'project';
  }

  private async findPotentiallyAffectedFiles(record: ChangeRecord): Promise<string[]> {
    // For now, return empty. In future, could use static analysis
    return [];
  }

  private pluralize(word: string, count: number): string {
    return count === 1 ? word : word + 's';
  }
}

// Types

export interface ChangeAnalysis {
  summary: string;
  impact: ImpactAnalysis;
  risks: Risk[];
  affectedComponents: string[];
  complexity: ComplexityScore;
  changeType: string;
}

export interface ImpactAnalysis {
  scope: 'isolated' | 'component' | 'module' | 'project';
  affectedDirectories: DirectoryImpact[];
  crossFileReferences: CrossFileImpact[];
  affectedModules: string[];
  potentiallyAffectedFiles: string[];
  aiInsights?: string[]; // AI-generated insights about the impact
}

export interface DirectoryImpact {
  directory: string;
  filesAffected: number;
  files: string[];
}

export interface CrossFileImpact {
  sourceFile: string;
  impactType: 'deletion' | 'api-change' | 'rename';
  affectedFiles: string[];
  severity: 'low' | 'medium' | 'high';
  description: string;
}

export interface Risk {
  level: 'low' | 'medium' | 'high';
  category: 'complexity' | 'breaking-change' | 'configuration' | 'scope' | 'security';
  description: string;
  recommendation: string;
}

export interface ComplexityScore {
  score: number;
  level: 'low' | 'medium' | 'high';
  description: string;
}
