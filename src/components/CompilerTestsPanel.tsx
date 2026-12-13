import { useState } from 'react';
import { CheckCircle2, XCircle, Play, Hammer } from 'lucide-react';
import type { HealthStatus, TestSuiteResponse } from '../types/atto';

interface CompilerTestsPanelProps {
  health: HealthStatus | null;
  onRefreshHealth: () => void;
}

const MILESTONES = [
  { id: 1, title: 'Language Specification & Monorepo', status: 'Verified', detail: 'Spec v0.1, EBNF grammar, CMake, Linux/Windows CI' },
  { id: 2, title: 'C++20 Lexer, Token System, Parser & AST', status: 'Verified', detail: 'SourceManager, DiagnosticsEngine, Lexer, Parser, attoc CLI' },
  { id: 3, title: 'Semantic Analyzer & Symbol Table', status: 'Planned', detail: 'Scope graph, identifier resolution, mutability validation' },
  { id: 4, title: 'Static Type System & Inference', status: 'Planned', detail: 'Type checker, generics instantiation, traits' },
  { id: 5, title: 'LLVM 18 IR Backend', status: 'IR Emitter Ready', detail: 'C++20 LLVMIRGenerator (.ll SSA IR); Bitcode (.bc) awaits LLVM 18 SDK' },
  { id: 6, title: 'Native Codegen & Linker', status: 'Planned', detail: 'ELF (Linux) and COFF/PE (Windows) executables' },
  { id: 7, title: 'Runtime ABI & Standard Library', status: 'Planned', detail: 'atto_rt memory model, core, strings, collections, math' },
  { id: 8, title: 'CLI & Language Server (LSP)', status: 'Planned', detail: 'atto build/run/test, shared LSP over stdio/JSON-RPC' },
];

export function CompilerTestsPanel({ health, onRefreshHealth }: CompilerTestsPanelProps) {
  const [testResult, setTestResult] = useState<TestSuiteResponse | null>(null);
  const [runningTests, setRunningTests] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);
  const [rebuildOutput, setRebuildOutput] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleRunTests() {
    setRunningTests(true);
    setError(null);
    try {
      const res = await fetch('/api/compiler/tests', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to execute C++ test suite');
      }
      setTestResult(data as TestSuiteResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test execution error');
    } finally {
      setRunningTests(false);
    }
  }

  async function handleRebuildCompiler() {
    setRebuilding(true);
    setError(null);
    try {
      const res = await fetch('/api/compiler/rebuild', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Rebuild failed');
      }
      setRebuildOutput(`Built C++20 attoc & atto_tests in ${data.durationMs}ms.\n${data.stdout || ''}`);
      onRefreshHealth();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Compiler rebuild error');
    } finally {
      setRebuilding(false);
    }
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
              C++20 Compiler Toolchain &amp; Test Runner
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              {health?.version || 'Checking compiler binary...'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRebuildCompiler}
              disabled={rebuilding}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Hammer className="w-3.5 h-3.5" />
              {rebuilding ? 'Compiling C++20...' : 'Rebuild Compiler (make)'}
            </button>
            <button
              type="button"
              onClick={handleRunTests}
              disabled={runningTests}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5" />
              {runningTests ? 'Running atto_tests...' : 'Run C++20 Test Suite'}
            </button>
          </div>
        </div>

        {error && (
          <div className="p-3 rounded-md border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200">
            {error}
          </div>
        )}

        {rebuildOutput && (
          <pre className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-200 text-xs font-mono overflow-x-auto">
            {rebuildOutput}
          </pre>
        )}

        {testResult ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800 pb-2">
              <span>
                Binary: <span className="font-mono text-slate-900 dark:text-slate-100">compiler/build/atto_tests</span>
              </span>
              <span className="font-mono tabular-nums">
                Exit {testResult.exitCode} · {testResult.tests.filter((t) => t.passed).length}/{testResult.tests.length} passed · {testResult.durationMs}ms
              </span>
            </div>
            <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-md">
              {testResult.tests.map((tc) => (
                <div key={tc.name} className="px-4 py-2.5 flex items-center justify-between gap-4 text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {tc.passed ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                    )}
                    <span className="font-mono text-slate-900 dark:text-slate-100 truncate">{tc.name}</span>
                  </div>
                  <span className="font-mono text-slate-500 dark:text-slate-400 shrink-0">
                    {tc.passed ? 'PASS' : `FAIL: ${tc.detail}`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 text-xs text-slate-600 dark:text-slate-400">
            Click &ldquo;Run C++20 Test Suite&rdquo; to execute the compiled <span className="font-mono">compiler/build/atto_tests</span> binary directly on the server.
          </div>
        )}
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Compiler Engineering Roadmap &amp; Verification Status
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Only verified C++20 frontend features are marked active; LLVM and runtime stages remain cleanly separated until implemented.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-4 font-medium">Milestone</th>
                <th className="py-2 pr-4 font-medium">Scope</th>
                <th className="py-2 pr-4 font-medium">Components</th>
                <th className="py-2 text-right font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {MILESTONES.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    M{m.id}
                  </td>
                  <td className="py-2.5 pr-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {m.title}
                  </td>
                  <td className="py-2.5 pr-4 text-slate-600 dark:text-slate-400">{m.detail}</td>
                  <td className="py-2.5 text-right whitespace-nowrap font-medium">
                    <span
                      className={
                        m.status === 'Verified'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }
                    >
                      {m.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
