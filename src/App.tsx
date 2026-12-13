import { useCallback, useEffect, useRef, useState } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import type * as Monaco from 'monaco-editor';
import {
  FileCode2,
  FolderTree,
  Play,
  Plus,
  Sun,
  Moon,
  AlertCircle,
  CheckCircle2,
  Terminal,
  Braces,
  ListTree,
  Cpu,
  Download,
} from 'lucide-react';
import { getEditorLanguageForPath, registerAttoLanguage } from './lib/attoMonaco';
import { downloadLearningGuidePdf } from './lib/learningGuidePdf';
import { AstTreeView } from './components/AstTreeView';
import { AgentStudioPanel } from './components/AgentStudioPanel';
import { CompilerTestsPanel } from './components/CompilerTestsPanel';
import { ArchitectureDocsPanel } from './components/ArchitectureDocsPanel';
import { GitHubConnectPanel } from './components/GitHubConnectPanel';
import type {
  AgentProfile,
  CompilerInspectResult,
  HealthStatus,
  RepoFile,
} from './types/atto';

type TopTab = 'workbench' | 'compiler' | 'agents' | 'architecture' | 'github';
type BottomTab = 'diagnostics' | 'tokens' | 'ast' | 'llvm' | 'output';

interface ScratchTab {
  path: string;
  name: string;
  content: string;
  editable: boolean;
}

const DEFAULT_ATTO_SOURCE = `app "HelloAtto"

fn main() -> Void {
    let name: String = "AttoLang"
    print("Welcome to " + name)
}
`;

export default function App() {
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [activeTopTab, setActiveTopTab] = useState<TopTab>('workbench');
  const [bottomTab, setBottomTab] = useState<BottomTab>('diagnostics');

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [repoFiles, setRepoFiles] = useState<RepoFile[]>([]);
  const [agents, setAgents] = useState<AgentProfile[]>([]);

  const [openTabs, setOpenTabs] = useState<ScratchTab[]>([
    {
      path: 'examples/hello.atto',
      name: 'hello.atto',
      content: DEFAULT_ATTO_SOURCE,
      editable: true,
    },
  ]);
  const [activePath, setActivePath] = useState<string>('examples/hello.atto');

  const [inspection, setInspection] = useState<CompilerInspectResult | null>(null);
  const [inspectLoading, setInspectLoading] = useState<boolean>(false);
  const [inspectError, setInspectError] = useState<string | null>(null);

  const monacoRef = useRef<typeof Monaco | null>(null);
  const editorRef = useRef<Monaco.editor.IStandaloneCodeEditor | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const fetchHealth = useCallback(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setHealth(d as HealthStatus))
      .catch(() => setHealth(null));
  }, []);

  useEffect(() => {
    fetchHealth();
    fetch('/api/files')
      .then((r) => r.json())
      .then((d) => setRepoFiles((d.files || []) as RepoFile[]))
      .catch(() => {});
    fetch('/api/agents')
      .then((r) => r.json())
      .then((d) => setAgents((d.agents || []) as AgentProfile[]))
      .catch(() => {});
  }, [fetchHealth]);

  const activeTab = openTabs.find((t) => t.path === activePath) || openTabs[0];

  const syncMonacoMarkers = useCallback((result: CompilerInspectResult | null) => {
    const monaco = monacoRef.current;
    const editor = editorRef.current;
    if (!monaco || !editor) return;
    const model = editor.getModel();
    if (!model) return;

    if (!result || !activeTab?.path.endsWith('.atto')) {
      monaco.editor.setModelMarkers(model, 'attoc', []);
      return;
    }

    const markers: Monaco.editor.IMarkerData[] = result.diagnostics.map((d) => ({
      severity:
        d.severity === 'error'
          ? monaco.MarkerSeverity.Error
          : d.severity === 'warning'
            ? monaco.MarkerSeverity.Warning
            : monaco.MarkerSeverity.Info,
      code: d.code,
      message: `${d.code}: ${d.message}`,
      startLineNumber: Math.max(1, d.line),
      startColumn: Math.max(1, d.column),
      endLineNumber: Math.max(1, d.endLine),
      endColumn: Math.max(2, d.endColumn),
    }));
    monaco.editor.setModelMarkers(model, 'attoc', markers);
  }, [activeTab?.path]);

  const runCompilerInspect = useCallback(
    async (codeOverride?: string, filenameOverride?: string) => {
      const code = codeOverride ?? activeTab?.content ?? '';
      const filename = filenameOverride ?? activeTab?.name ?? 'main.atto';
      if (!filename.endsWith('.atto')) {
        return;
      }
      setInspectLoading(true);
      setInspectError(null);
      try {
        const res = await fetch('/api/compiler/inspect', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code, filename }),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'Compiler check failed');
        }
        const result = data as CompilerInspectResult;
        setInspection(result);
        syncMonacoMarkers(result);
      } catch (err) {
        setInspectError(err instanceof Error ? err.message : 'Unable to reach C++ compiler endpoint');
      } finally {
        setInspectLoading(false);
      }
    },
    [activeTab?.content, activeTab?.name, syncMonacoMarkers],
  );

  // Run initial real C++20 attoc check on mount
  useEffect(() => {
    runCompilerInspect(DEFAULT_ATTO_SOURCE, 'hello.atto');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleEditorMount: OnMount = (editor, monaco) => {
    monacoRef.current = monaco;
    editorRef.current = editor;
    registerAttoLanguage(monaco);
    monaco.editor.setTheme(theme === 'dark' ? 'atto-dark' : 'atto-light');
    if (inspection) {
      syncMonacoMarkers(inspection);
    }
  };

  useEffect(() => {
    if (monacoRef.current) {
      monacoRef.current.editor.setTheme(theme === 'dark' ? 'atto-dark' : 'atto-light');
    }
  }, [theme]);

  async function handleOpenRepoFile(file: RepoFile) {
    setActiveTopTab('workbench');
    const existing = openTabs.find((t) => t.path === file.path);
    if (existing) {
      setActivePath(existing.path);
      if (existing.path.endsWith('.atto')) {
        runCompilerInspect(existing.content, existing.name);
      }
      return;
    }

    try {
      const res = await fetch(`/api/files/content?path=${encodeURIComponent(file.path)}`);
      const data = await res.json();
      if (!res.ok) return;
      const newTab: ScratchTab = {
        path: file.path,
        name: file.name,
        content: data.content || '',
        editable: file.path.endsWith('.atto'),
      };
      setOpenTabs((prev) => [...prev, newTab]);
      setActivePath(newTab.path);
      if (newTab.path.endsWith('.atto')) {
        runCompilerInspect(newTab.content, newTab.name);
      } else {
        syncMonacoMarkers(null);
      }
    } catch {
      // ignore fetch error
    }
  }

  function handleCreateNewAttoFile() {
    const idx = openTabs.filter((t) => t.path.startsWith('scratch/')).length + 1;
    const name = `module_${idx}.atto`;
    const filePath = `scratch/${name}`;
    const starter = `app "Module${idx}"\n\nfn main() -> Void {\n    let count: Int = 1\n    print(count)\n}\n`;
    setOpenTabs((prev) => [...prev, { path: filePath, name, content: starter, editable: true }]);
    setActivePath(filePath);
    setActiveTopTab('workbench');
    runCompilerInspect(starter, name);
  }

  function handleEditorChange(val: string | undefined) {
    const next = val ?? '';
    setOpenTabs((prev) =>
      prev.map((tab) => (tab.path === activePath ? { ...tab, content: next } : tab)),
    );
  }

  function handleApplyAgentCode(code: string, inspectResult?: CompilerInspectResult) {
    if (!activeTab?.editable) {
      const name = 'agent_output.atto';
      const filePath = `scratch/${name}`;
      setOpenTabs((prev) => {
        const filtered = prev.filter((t) => t.path !== filePath);
        return [...filtered, { path: filePath, name, content: code, editable: true }];
      });
      setActivePath(filePath);
    } else {
      setOpenTabs((prev) =>
        prev.map((tab) => (tab.path === activePath ? { ...tab, content: code } : tab)),
      );
    }
    setActiveTopTab('workbench');
    if (inspectResult) {
      setInspection(inspectResult);
      syncMonacoMarkers(inspectResult);
    } else {
      runCompilerInspect(code, activeTab?.editable ? activeTab.name : 'agent_output.atto');
    }
  }

  const exampleFiles = repoFiles.filter((f) => f.group === 'examples');
  const compilerFiles = repoFiles.filter((f) => f.group === 'compiler');

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Strictly 3-zone Top Bar Contract */}
      <header className="h-14 px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-8 shrink-0">
        <a
          href="#workbench"
          onClick={(e) => {
            e.preventDefault();
            setActiveTopTab('workbench');
          }}
          className="text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
        >
          Atto-Lang Intelligence Compiler
        </a>

        <nav className="flex items-center gap-6 text-sm font-medium">
          {(
            [
              ['workbench', 'Workbench'],
              ['compiler', 'Compiler'],
              ['agents', 'Agents'],
              ['architecture', 'Help Docs'],
              ['github', 'GitHub'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTopTab(id)}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTopTab === id
                  ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => {
              setActiveTopTab('workbench');
              runCompilerInspect();
            }}
            disabled={inspectLoading}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Play className="w-3.5 h-3.5" />
            {inspectLoading ? 'Parsing...' : 'Check Syntax'}
          </button>
        </div>
      </header>

      {activeTopTab === 'workbench' && (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Workspace Secondary Toolbar */}
          <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
              <span>One Language. Multiple Platforms.</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-800 dark:text-slate-200">
                {health?.attocBuilt ? 'C++20 attoc ready' : 'Compiler check pending'}
              </span>
              {inspection && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {inspection.tokenCount} tokens · {inspection.errorCount} errors · {inspection.durationMs}ms
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => downloadLearningGuidePdf()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Learning PDF
              </button>
              <button
                type="button"
                onClick={handleCreateNewAttoFile}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                New .atto File
              </button>
              <button
                type="button"
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                aria-label="Toggle color theme"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 whitespace-nowrap"
              >
                {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                {theme === 'dark' ? 'Light' : 'Dark'}
              </button>
            </div>
          </div>

          {/* 3-Column IDE Grid */}
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-[700px]">
            {/* Left Sidebar: Project Explorer */}
            <aside className="lg:col-span-2 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col min-h-0">
              <div className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <FolderTree className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Explorer</span>
              </div>
              <div className="flex-1 overflow-y-auto p-2 space-y-4 text-xs">
                <div>
                  <div className="px-2 py-1 font-medium text-slate-500 dark:text-slate-400">
                    Examples (.atto)
                  </div>
                  <div className="space-y-0.5">
                    {exampleFiles.map((file) => (
                      <button
                        key={file.path}
                        type="button"
                        onClick={() => handleOpenRepoFile(file)}
                        className={`w-full text-left px-2 py-1.5 rounded flex items-center gap-2 transition-colors truncate ${
                          activePath === file.path
                            ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-medium'
                            : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <FileCode2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate font-mono">{file.name}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="px-2 py-1 font-medium text-slate-500 dark:text-slate-400">
                    C++20 Compiler
                  </div>
                  <div className="space-y-0.5">
                    {compilerFiles.map((file) => (
                      <button
                        key={file.path}
                        type="button"
                        onClick={() => handleOpenRepoFile(file)}
                        className={`w-full text-left px-2 py-1.5 rounded flex items-center gap-2 transition-colors truncate ${
                          activePath === file.path
                            ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-medium'
                            : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        <span className="truncate font-mono">{file.path.replace('compiler/', '')}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </aside>

            {/* Center: Monaco Editor + Bottom Diagnostics/AST/Tokens */}
            <main className="lg:col-span-6 flex flex-col min-h-0 border-r border-slate-200 dark:border-slate-800">
              {/* File Tabs */}
              <div className="flex items-center gap-1 px-2 pt-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950 overflow-x-auto">
                {openTabs.map((tab) => (
                  <button
                    key={tab.path}
                    type="button"
                    onClick={() => {
                      setActivePath(tab.path);
                      if (tab.path.endsWith('.atto')) {
                        runCompilerInspect(tab.content, tab.name);
                      } else {
                        syncMonacoMarkers(null);
                      }
                    }}
                    className={`px-3 py-1.5 text-xs font-mono rounded-t border-t border-x transition-colors whitespace-nowrap shrink-0 ${
                      activePath === tab.path
                        ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-900 dark:text-slate-100 font-medium'
                        : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    {tab.name}
                    {!tab.editable && ' (read-only)'}
                  </button>
                ))}
              </div>

              {/* Monaco Code Editor */}
              <div className="h-[420px] bg-white dark:bg-[#0B1120]">
                <Editor
                  height="100%"
                  path={activeTab?.path}
                  language={getEditorLanguageForPath(activeTab?.path || 'main.atto')}
                  value={activeTab?.content || ''}
                  onChange={handleEditorChange}
                  onMount={handleEditorMount}
                  theme={theme === 'dark' ? 'atto-dark' : 'atto-light'}
                  options={{
                    readOnly: !activeTab?.editable,
                    minimap: { enabled: false },
                    fontSize: 13,
                    fontFamily: 'JetBrains Mono, monospace',
                    lineNumbers: 'on',
                    scrollBeyondLastLine: false,
                    automaticLayout: true,
                    tabSize: 4,
                    padding: { top: 12 },
                  }}
                />
              </div>

              {/* Bottom Output Panel */}
              <div className="flex-1 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col min-h-[240px]">
                <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    {(
                      [
                        ['diagnostics', 'Diagnostics', AlertCircle],
                        ['tokens', 'Token Stream', Braces],
                        ['ast', 'AST Explorer', ListTree],
                        ['llvm', 'LLVM IR', Cpu],
                        ['output', 'Compiler Output', Terminal],
                      ] as const
                    ).map(([id, label, Icon]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setBottomTab(id)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                          bottomTab === id
                            ? 'bg-slate-100 dark:bg-slate-800 text-indigo-600 dark:text-indigo-400'
                            : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {label}
                      </button>
                    ))}
                  </div>
                  {inspection && (
                    <span className="text-xs font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {inspection.compiler}
                    </span>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto p-3 text-xs">
                  {inspectError && (
                    <div className="p-2.5 rounded border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-rose-800 dark:text-rose-200 mb-2">
                      {inspectError}
                    </div>
                  )}

                  {bottomTab === 'diagnostics' && (
                    <div>
                      {!activeTab?.path.endsWith('.atto') ? (
                        <p className="text-slate-500 dark:text-slate-400">
                          Viewing C++20 compiler source. Select an `.atto` file to run lexical and syntax diagnostics.
                        </p>
                      ) : inspection && inspection.diagnostics.length === 0 ? (
                        <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 py-2">
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                          <span>
                            No syntax or lexical errors in {inspection.file} ({inspection.tokenCount} tokens parsed in {inspection.durationMs}ms).
                          </span>
                        </div>
                      ) : (
                        <div className="divide-y divide-slate-200 dark:divide-slate-800">
                          {(inspection?.diagnostics || []).map((d, i) => (
                            <div key={i} className="py-2 flex items-start justify-between gap-4">
                              <div className="space-y-0.5">
                                <div className="font-medium text-rose-700 dark:text-rose-400">
                                  {d.code} · {d.message}
                                </div>
                                <div className="font-mono text-slate-500 dark:text-slate-400">
                                  {d.file}:{d.line}:{d.column}
                                </div>
                              </div>
                              <span className="font-mono text-slate-500 dark:text-slate-400 shrink-0">
                                {d.severity}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {bottomTab === 'tokens' && (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left font-mono text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                            <th className="py-1.5 pr-4 font-medium">Span</th>
                            <th className="py-1.5 pr-4 font-medium">Kind</th>
                            <th className="py-1.5 pr-4 font-medium">Lexeme</th>
                            <th className="py-1.5 font-medium">Literal</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
                          {(inspection?.tokens || []).map((tok, i) => (
                            <tr key={i}>
                              <td className="py-1 pr-4 text-slate-500 dark:text-slate-400 tabular-nums">
                                {tok.line}:{tok.column}
                              </td>
                              <td className="py-1 pr-4 text-indigo-700 dark:text-indigo-400">{tok.kind}</td>
                              <td className="py-1 pr-4 text-slate-900 dark:text-slate-100">{tok.lexeme || '—'}</td>
                              <td className="py-1 text-emerald-700 dark:text-emerald-400">{tok.literal || '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {bottomTab === 'ast' && (
                    <div>
                      {inspection?.ast ? (
                        <AstTreeView data={inspection.ast} />
                      ) : (
                        <p className="text-slate-500 dark:text-slate-400">No AST available.</p>
                      )}
                    </div>
                  )}

                  {bottomTab === 'llvm' && (
                    <div>
                      {inspection?.llvmIr ? (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                            <span>
                              Emitted by C++20 LLVMIRGenerator ·{' '}
                              {inspection.llvmBitcodeSupported
                                ? 'Bitcode (.bc) enabled'
                                : 'Textual .ll IR (Bitcode requires CMake -DATTO_ENABLE_LLVM=ON)'}
                            </span>
                          </div>
                          <pre className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
                            {inspection.llvmIr}
                          </pre>
                        </div>
                      ) : (
                        <p className="text-slate-500 dark:text-slate-400">
                          {inspection && !inspection.ok
                            ? 'Fix syntax/lexical errors first to emit LLVM IR.'
                            : 'No LLVM IR generated yet.'}
                        </p>
                      )}
                    </div>
                  )}

                  {bottomTab === 'output' && (
                    <div className="space-y-2 font-mono text-xs">
                      <div className="text-slate-700 dark:text-slate-300">
                        $ attoc --json {activeTab?.name || 'main.atto'}
                      </div>
                      {inspection ? (
                        <div className="space-y-1 text-slate-600 dark:text-slate-400">
                          <div>Compiler: {inspection.compiler}</div>
                          <div>
                            Result: {inspection.ok ? 'OK (0 errors)' : `FAILED (${inspection.errorCount} error(s))`}
                          </div>
                          <div>Tokens: {inspection.tokenCount}</div>
                          <div>Frontend Stage: Lexical Analysis + Recursive-Descent AST (Verified)</div>
                          <div>
                            LLVM CodeGen: Textual LLVM 18 IR (.ll) emitted (
                            {inspection.llvmBitcodeSupported
                              ? 'Bitcode .bc enabled'
                              : 'Bitcode .bc / Native Binary requires LLVM 18 SDK via CMake'}
                            )
                          </div>
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              </div>
            </main>

            {/* Right Sidebar: Multi-Agent Studio */}
            <aside className="lg:col-span-4 min-h-0 flex flex-col">
              <AgentStudioPanel
                agents={agents}
                activeCode={activeTab?.content || ''}
                activeFilename={activeTab?.name || 'main.atto'}
                inspection={inspection}
                geminiConfigured={Boolean(health?.geminiConfigured)}
                onApplyCode={handleApplyAgentCode}
              />
            </aside>
          </div>
        </div>
      )}

      {activeTopTab === 'compiler' && (
        <main className="flex-1 p-6">
          <CompilerTestsPanel health={health} onRefreshHealth={fetchHealth} />
        </main>
      )}

      {activeTopTab === 'agents' && (
        <main className="flex-1 p-6">
          <div className="h-[720px]">
            <AgentStudioPanel
              agents={agents}
              activeCode={activeTab?.content || ''}
              activeFilename={activeTab?.name || 'main.atto'}
              inspection={inspection}
              geminiConfigured={Boolean(health?.geminiConfigured)}
              onApplyCode={handleApplyAgentCode}
              fullPage
            />
          </div>
        </main>
      )}

      {activeTopTab === 'architecture' && (
        <main className="flex-1 p-6">
          <ArchitectureDocsPanel files={repoFiles} />
        </main>
      )}

      {activeTopTab === 'github' && (
        <main className="flex-1 p-6">
          <GitHubConnectPanel
            activeFilePath={activeTab?.path || ''}
            activeFileContent={activeTab?.content || ''}
          />
        </main>
      )}

      <footer className="px-6 py-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center text-xs text-slate-600 dark:text-slate-400 shrink-0">
        Authored by Arun Kumar | Original concept, design and development. All rights reserved. Unauthorized copying, reproduction or distribution is prohibited.
      </footer>
    </div>
  );
}
