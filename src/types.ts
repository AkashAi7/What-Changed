/**
 * Types for Agent Change Tracker
 */

export interface ChangeRecord {
  id: string;
  timestamp: number;
  agentName: string;
  action: ChangeAction;
  files: FileChange[];
  context: ChangeContext;
  summary: string;
  metadata: ChangeMetadata;
  analysis?: ChangeAnalysisData;
}

export interface ChangeAnalysisData {
  detailedSummary: string;
  impactScope: 'isolated' | 'component' | 'module' | 'project';
  affectedComponents: string[];
  risks: RiskData[];
  complexity: ComplexityData;
  changeType: string;
  crossFileImpacts: CrossFileImpactData[];
}

export enum ChangeAction {
  CREATE = 'create',
  MODIFY = 'modify',
  DELETE = 'delete',
  RENAME = 'rename',
  REFACTOR = 'refactor'
}

export interface FileChange {
  path: string;
  action: ChangeAction;
  beforeContent?: string;
  afterContent?: string;
  diff?: string;
  linesAdded: number;
  linesRemoved: number;
}

export interface ChangeContext {
  userPrompt: string;
  agentReasoning?: string;
  relatedChanges?: string[];
  sessionId?: string;
  conversationContext?: string;
}

export interface ChangeMetadata {
  workspaceFolder: string;
  branch?: string;
  commitHash?: string;
  tags?: string[];
  userAnnotations?: string;
}

export interface ChangeHistoryQuery {
  startDate?: number;
  endDate?: number;
  agentName?: string;
  filePattern?: string;
  action?: ChangeAction;
  searchText?: string;
}

export interface RiskData {
  level: 'low' | 'medium' | 'high';
  category: string;
  description: string;
  recommendation: string;
}

export interface ComplexityData {
  score: number;
  level: 'low' | 'medium' | 'high';
  description: string;
}

export interface CrossFileImpactData {
  sourceFile: string;
  impactType: string;
  affectedFiles: string[];
  severity: 'low' | 'medium' | 'high';
  description: string;
}

export interface StorageManager {
  saveChange(change: ChangeRecord): Promise<void>;
  getChanges(query?: ChangeHistoryQuery): Promise<ChangeRecord[]>;
  getChangeById(id: string): Promise<ChangeRecord | undefined>;
  deleteChange(id: string): Promise<void>;
  clearHistory(): Promise<void>;
  exportHistory(format: 'json' | 'csv' | 'markdown'): Promise<string>;
}


