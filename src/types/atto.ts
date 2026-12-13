export interface CompilerDiagnostic {
  severity: 'error' | 'warning' | 'note';
  code: string;
  message: string;
  file: string;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
}

export interface CompilerToken {
  kind: string;
  lexeme: string;
  literal: string;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
}

export interface CompilerInspectResult {
  ok: boolean;
  compiler: string;
  file: string;
  tokenCount: number;
  errorCount: number;
  durationMs: number;
  llvmBitcodeSupported?: boolean;
  llvmIr?: string;
  tokens: CompilerToken[];
  ast: Record<string, unknown> | null;
  diagnostics: CompilerDiagnostic[];
}

export interface RepoFile {
  path: string;
  name: string;
  group: 'examples' | 'compiler' | 'docs' | 'build';
  size: number;
}

export type AgentId = 'lexer' | 'parser' | 'typechecker' | 'llvm';

export interface AgentProfile {
  id: AgentId;
  name: string;
  role: string;
  focus: string;
  capabilities: string[];
}

export interface AgentCodeVerification {
  ok: boolean;
  errorCount: number;
  tokenCount: number;
  durationMs: number;
  diagnostics: CompilerDiagnostic[];
  inspection: CompilerInspectResult;
}

export interface CollaborativeChatItem {
  id: string;
  kind: 'user' | 'compiler' | 'agent' | 'error';
  agentId?: AgentId;
  agentName?: string;
  role?: string;
  text: string;
  streaming?: boolean;
  suggestedCode?: string | null;
  verification?: AgentCodeVerification | null;
  compilerSummary?: {
    file: string;
    ok: boolean;
    tokenCount: number;
    errorCount: number;
    durationMs: number;
  };
  timestamp: string;
}

export interface AgentChatMessage {
  id: string;
  sender: 'user' | 'agent' | 'error';
  agentId?: string;
  agentName?: string;
  text: string;
  suggestedCode?: string | null;
  timestamp: string;
}

export interface PipelineTraceStep {
  step: number;
  agentId: string;
  agentName: string;
  status: 'completed' | 'repaired' | 'warning';
  summary: string;
  detail?: string;
}

export interface PipelineResult {
  ok: boolean;
  code: string;
  inspection: CompilerInspectResult;
  trace: PipelineTraceStep[];
}

export interface TestCaseResult {
  passed: boolean;
  name: string;
  detail: string;
}

export interface TestSuiteResponse {
  ok: boolean;
  exitCode: number;
  durationMs: number;
  tests: TestCaseResult[];
  rawOutput: string;
}

export interface HealthStatus {
  ok: boolean;
  attocBuilt: boolean;
  testsBuilt: boolean;
  version: string;
  geminiConfigured: boolean;
}

export interface GitHubAuthUser {
  login: string;
  name: string | null;
  avatarUrl: string;
  htmlUrl: string;
}

export interface GitHubAuthStatus {
  connected: boolean;
  configured: boolean;
  callbackUrl: string;
  user: GitHubAuthUser | null;
}

export interface GitHubRepo {
  id: number;
  name: string;
  fullName: string;
  isPrivate: boolean;
  defaultBranch: string;
  htmlUrl: string;
  description: string | null;
}

export interface GitHubPushResult {
  ok: boolean;
  commitSha: string;
  commitUrl: string;
  filesCount: number;
  branch: string;
}

