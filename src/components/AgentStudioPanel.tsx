import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Play,
  Send,
  Square,
  ScanText,
  GitBranch,
  ShieldCheck,
  Cpu,
  Terminal,
  Trash2,
} from 'lucide-react';
import type {
  AgentId,
  AgentProfile,
  CollaborativeChatItem,
  CompilerInspectResult,
  PipelineResult,
} from '../types/atto';

interface AgentStudioPanelProps {
  agents: AgentProfile[];
  activeCode: string;
  activeFilename: string;
  inspection: CompilerInspectResult | null;
  geminiConfigured: boolean;
  onApplyCode: (code: string, inspectResult?: CompilerInspectResult) => void;
  fullPage?: boolean;
}

const AGENT_ICONS: Record<AgentId, typeof Cpu> = {
  lexer: ScanText,
  parser: GitBranch,
  typechecker: ShieldCheck,
  llvm: Cpu,
};

const AGENT_COLORS: Record<AgentId, string> = {
  lexer: 'text-sky-600 dark:text-sky-400',
  parser: 'text-indigo-600 dark:text-indigo-400',
  typechecker: 'text-emerald-600 dark:text-emerald-400',
  llvm: 'text-violet-600 dark:text-violet-400',
};

export function AgentStudioPanel({
  agents,
  activeCode,
  activeFilename,
  inspection,
  geminiConfigured,
  onApplyCode,
  fullPage = false,
}: AgentStudioPanelProps) {
  const [viewMode, setViewMode] = useState<'collaborate' | 'pipeline'>('collaborate');
  const [collabMode, setCollabMode] = useState<'debug' | 'refactor'>('debug');
  const [selectedAgents, setSelectedAgents] = useState<AgentId[]>([
    'lexer',
    'parser',
    'typechecker',
    'llvm',
  ]);
  const [prompt, setPrompt] = useState('');
  const [items, setItems] = useState<CollaborativeChatItem[]>([]);
  const [streaming, setStreaming] = useState(false);

  const [pipelineGoal, setPipelineGoal] = useState(
    'Write a Calculator struct with add and multiply methods and a main function',
  );
  const [pipelineLoading, setPipelineLoading] = useState(false);
  const [pipelineResult, setPipelineResult] = useState<PipelineResult | null>(null);
  const [pipelineError, setPipelineError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [items]);

  function toggleParticipant(id: AgentId) {
    setSelectedAgents((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((item) => item !== id) : prev;
      }
      const order: AgentId[] = ['lexer', 'parser', 'typechecker', 'llvm'];
      return order.filter((a) => prev.includes(a) || a === id);
    });
  }

  function insertMention(id: AgentId) {
    const tag = `@${id} `;
    if (!prompt.includes(`@${id}`)) {
      setPrompt((prev) => (prev ? `${prev.trimEnd()} ${tag}` : tag));
    }
  }

  function handleStopStream() {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
    setItems((prev) => prev.map((it) => (it.streaming ? { ...it, streaming: false } : it)));
  }

  async function handleSendCollaborative(customPrompt?: string) {
    const trimmed = (customPrompt ?? prompt).trim();
    if (!trimmed || streaming) return;

    const nowLabel = () =>
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const userItem: CollaborativeChatItem = {
      id: `user-${Date.now()}`,
      kind: 'user',
      text: trimmed,
      timestamp: nowLabel(),
    };

    const historyPayload = items
      .filter((it) => it.kind === 'user' || it.kind === 'agent')
      .slice(-8)
      .map((it) => ({
        speaker: it.kind === 'user' ? 'Developer' : it.agentName || 'Agent',
        text: it.text,
      }));

    setItems((prev) => [...prev, userItem]);
    if (!customPrompt) setPrompt('');
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    let currentStreamingItemId: string | null = null;

    try {
      const response = await fetch('/api/agents/collaborate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          message: trimmed,
          mode: collabMode,
          participants: selectedAgents,
          code: activeCode,
          filename: activeFilename,
          history: historyPayload,
        }),
      });

      if (!response.ok || !response.body) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.error || `Collaboration request failed (${response.status})`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      const handleEvent = (eventType: string, rawData: string) => {
        if (!rawData) return;
        const payload = JSON.parse(rawData);

        if (eventType === 'compiler_check') {
          setItems((prev) => [
            ...prev,
            {
              id: `cmp-${Date.now()}-${Math.random()}`,
              kind: 'compiler',
              text: payload.ok
                ? `C++20 attoc verified ${payload.file} (${payload.tokenCount} tokens, 0 errors, ${payload.durationMs}ms)`
                : `C++20 attoc found ${payload.errorCount} error(s) in ${payload.file} (${payload.tokenCount} tokens, ${payload.durationMs}ms)`,
              compilerSummary: payload,
              timestamp: nowLabel(),
            },
          ]);
        } else if (eventType === 'agent_start') {
          const itemId = `agent-${payload.agentId}-${Date.now()}-${Math.random()}`;
          currentStreamingItemId = itemId;
          setItems((prev) => [
            ...prev,
            {
              id: itemId,
              kind: 'agent',
              agentId: payload.agentId,
              agentName: payload.agentName,
              role: payload.role,
              text: '',
              streaming: true,
              timestamp: nowLabel(),
            },
          ]);
        } else if (eventType === 'agent_delta') {
          setItems((prev) =>
            prev.map((it) =>
              it.id === currentStreamingItemId
                ? { ...it, text: it.text + String(payload.delta || '') }
                : it,
            ),
          );
        } else if (eventType === 'agent_done') {
          const targetId = currentStreamingItemId;
          setItems((prev) =>
            prev.map((it) =>
              it.id === targetId
                ? {
                    ...it,
                    text: payload.text ?? it.text,
                    streaming: false,
                    suggestedCode: payload.suggestedCode ?? null,
                    verification: payload.verification ?? null,
                  }
                : it,
            ),
          );
          currentStreamingItemId = null;
        } else if (eventType === 'error') {
          setItems((prev) => [
            ...prev,
            {
              id: `err-${Date.now()}`,
              kind: 'error',
              text: payload.error || 'Agent collaboration error.',
              timestamp: nowLabel(),
            },
          ]);
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let boundaryIndex = buffer.indexOf('\n\n');
        while (boundaryIndex !== -1) {
          const rawEvent = buffer.slice(0, boundaryIndex);
          buffer = buffer.slice(boundaryIndex + 2);

          let eventType = 'message';
          const dataLines: string[] = [];
          for (const line of rawEvent.split('\n')) {
            if (line.startsWith('event:')) {
              eventType = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim());
            }
          }
          if (dataLines.length > 0) {
            handleEvent(eventType, dataLines.join('\n'));
          }
          boundaryIndex = buffer.indexOf('\n\n');
        }
      }
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        setItems((prev) => [
          ...prev.map((it) => (it.streaming ? { ...it, streaming: false } : it)),
          {
            id: `err-${Date.now()}`,
            kind: 'error',
            text: err instanceof Error ? err.message : 'Unable to reach multi-agent service.',
            timestamp: nowLabel(),
          },
        ]);
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
    }
  }

  async function handleRunPipeline() {
    if (!pipelineGoal.trim() || pipelineLoading) return;
    setPipelineLoading(true);
    setPipelineError(null);
    try {
      const res = await fetch('/api/agents/pipeline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          goal: pipelineGoal.trim(),
          currentCode: activeCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Pipeline failed');
      }
      setPipelineResult(data as PipelineResult);
    } catch (err) {
      setPipelineError(err instanceof Error ? err.message : 'Pipeline execution error');
    } finally {
      setPipelineLoading(false);
    }
  }

  return (
    <div
      className={`flex flex-col h-full bg-white dark:bg-slate-900 ${
        fullPage
          ? 'max-w-6xl mx-auto border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden'
          : ''
      }`}
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
            Multi-Agent Collaboration
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
            Lexer · Parser · Typechecker · LLVM CodeGen ·{' '}
            {geminiConfigured ? 'Live stream ready' : 'API key missing'}
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('collaborate')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              viewMode === 'collaborate'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Live Chat
          </button>
          <button
            type="button"
            onClick={() => setViewMode('pipeline')}
            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              viewMode === 'pipeline'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Auto Build
          </button>
        </div>
      </div>

      {viewMode === 'collaborate' ? (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Controls: Mode & Participating Agents */}
          <div className="px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded">
                <button
                  type="button"
                  onClick={() => setCollabMode('debug')}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                    collabMode === 'debug'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Debug
                </button>
                <button
                  type="button"
                  onClick={() => setCollabMode('refactor')}
                  className={`px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap ${
                    collabMode === 'refactor'
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Refactor
                </button>
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <span className="font-mono truncate max-w-[140px]">{activeFilename}</span>
                {inspection && (
                  <span className="font-mono tabular-nums">
                    {inspection.errorCount} err
                  </span>
                )}
                {items.length > 0 && !streaming && (
                  <button
                    type="button"
                    onClick={() => setItems([])}
                    title="Clear thread"
                    className="p-1 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {agents.map((agent) => {
                const active = selectedAgents.includes(agent.id);
                const Icon = AGENT_ICONS[agent.id] || Cpu;
                return (
                  <button
                    key={agent.id}
                    type="button"
                    onClick={() => toggleParticipant(agent.id)}
                    onDoubleClick={() => insertMention(agent.id)}
                    title={`${agent.role} — click to toggle, double-click to @mention`}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'border-indigo-500/60 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-800 dark:text-indigo-200'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                  >
                    <Icon className={`w-3 h-3 ${active ? AGENT_COLORS[agent.id] : ''}`} />
                    <span>{agent.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Shared Multi-Agent Transcript */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {items.length === 0 ? (
              <div className="space-y-4">
                <div className="p-3.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 space-y-2">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Real-Time Compiler Engineering Room
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Selected agents inspect the active <span className="font-mono">.atto</span> buffer and real C++20{' '}
                    <span className="font-mono">attoc</span> diagnostics, then stream findings sequentially—handing off token, AST, type, and LLVM IR analysis in one thread. Use{' '}
                    <span className="font-mono">@lexer</span>, <span className="font-mono">@parser</span>,{' '}
                    <span className="font-mono">@typechecker</span>, or <span className="font-mono">@llvm</span> to target specific specialists.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Start a collaborative session
                  </div>
                  <div className="grid grid-cols-1 gap-1.5">
                    {[
                      {
                        label: 'Debug active snippet across all 4 compiler stages',
                        prompt: 'Collaborate to debug any lexical, syntax, type, or LLVM lowering issues in the current snippet.',
                        mode: 'debug' as const,
                      },
                      {
                        label: 'Refactor into strongly-typed structs and pure functions',
                        prompt: 'Refactor the active code into clean AttoLang structs and typed functions, verifying AST and LLVM IR readiness.',
                        mode: 'refactor' as const,
                      },
                      {
                        label: 'Audit token stream & recursive-descent AST (@lexer @parser)',
                        prompt: '@lexer @parser Inspect the token stream and AST structure for edge cases or grammar improvements.',
                        mode: 'debug' as const,
                      },
                      {
                        label: 'Check static types & LLVM 18 lowering plan (@typechecker @llvm)',
                        prompt: '@typechecker @llvm Verify all parameter/return types and sketch the Milestone 5 LLVM IR lowering.',
                        mode: 'refactor' as const,
                      },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setCollabMode(preset.mode);
                          handleSendCollaborative(preset.prompt);
                        }}
                        className="w-full text-left px-3 py-2 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-indigo-500 text-xs text-slate-700 dark:text-slate-300 transition-colors"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              items.map((item) => {
                if (item.kind === 'user') {
                  return (
                    <div
                      key={item.id}
                      className="p-3 rounded-md border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/20 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                        <span className="font-semibold text-indigo-800 dark:text-indigo-300">
                          Developer ({collabMode})
                        </span>
                        <span className="font-mono tabular-nums">{item.timestamp}</span>
                      </div>
                      <div className="text-slate-900 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
                        {item.text}
                      </div>
                    </div>
                  );
                }

                if (item.kind === 'compiler') {
                  return (
                    <div
                      key={item.id}
                      className="px-3 py-2 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-950/70 flex items-center justify-between gap-2 text-xs font-mono"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <Terminal className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                        <span className="text-slate-700 dark:text-slate-300 truncate">
                          {item.text}
                        </span>
                      </div>
                      <span
                        className={
                          item.compilerSummary?.ok
                            ? 'text-emerald-700 dark:text-emerald-400 shrink-0'
                            : 'text-amber-700 dark:text-amber-400 shrink-0'
                        }
                      >
                        {item.compilerSummary?.ok ? 'PASS' : 'DIAGNOSTICS'}
                      </span>
                    </div>
                  );
                }

                if (item.kind === 'error') {
                  return (
                    <div
                      key={item.id}
                      className="p-3 rounded-md border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200"
                    >
                      {item.text}
                    </div>
                  );
                }

                const Icon = (item.agentId && AGENT_ICONS[item.agentId]) || Cpu;
                const iconColor = (item.agentId && AGENT_COLORS[item.agentId]) || 'text-indigo-500';

                return (
                  <div
                    key={item.id}
                    className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50 text-xs space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Icon className={`w-3.5 h-3.5 shrink-0 ${iconColor}`} />
                        <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {item.agentName}
                        </span>
                        {item.role && (
                          <span className="text-slate-500 dark:text-slate-400 truncate">
                            · {item.role}
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-slate-400 dark:text-slate-500 tabular-nums shrink-0">
                        {item.streaming ? 'Streaming...' : item.timestamp}
                      </span>
                    </div>

                    <div className="text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                      {item.text || (item.streaming ? 'Analyzing...' : '')}
                    </div>

                    {item.suggestedCode && (
                      <div className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-mono">
                          {item.verification ? (
                            item.verification.ok ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                <span className="text-emerald-700 dark:text-emerald-400">
                                  Verified by C++20 attoc · {item.verification.tokenCount} tokens · 0 errors
                                </span>
                              </>
                            ) : (
                              <>
                                <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                <span className="text-amber-700 dark:text-amber-400">
                                  attoc check: {item.verification.errorCount} error(s)
                                </span>
                              </>
                            )
                          ) : null}
                        </div>

                        <button
                          type="button"
                          onClick={() =>
                            onApplyCode(item.suggestedCode!, item.verification?.inspection)
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
                        >
                          Apply to Editor
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Composer */}
          <div className="p-3 border-t border-slate-200 dark:border-slate-800 space-y-2 bg-white dark:bg-slate-900">
            <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 overflow-x-auto">
              <span className="shrink-0">Mention:</span>
              {agents.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => insertMention(a.id)}
                  className="font-mono hover:text-indigo-600 dark:hover:text-indigo-400 whitespace-nowrap shrink-0"
                >
                  @{a.id}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    handleSendCollaborative();
                  }
                }}
                placeholder={`Ask ${selectedAgents.length} agents to ${collabMode} ${activeFilename}...`}
                className="flex-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              {streaming ? (
                <button
                  type="button"
                  onClick={handleStopStream}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
                >
                  <Square className="w-3 h-3" />
                  Stop
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSendCollaborative()}
                  disabled={!prompt.trim()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-medium whitespace-nowrap shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  Collaborate
                </button>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Autonomous Multi-Agent Build Goal
            </label>
            <textarea
              value={pipelineGoal}
              onChange={(e) => setPipelineGoal(e.target.value)}
              rows={3}
              placeholder="Describe an AttoLang module, struct, or algorithm..."
              className="w-full rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Parser · Typechecker · Real C++20 attoc · LLVM CodeGen
              </span>
              <button
                type="button"
                onClick={handleRunPipeline}
                disabled={pipelineLoading || !pipelineGoal.trim()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <Play className="w-3.5 h-3.5" />
                {pipelineLoading ? 'Running Pipeline...' : 'Run Auto Build'}
              </button>
            </div>
          </div>

          {pipelineError && (
            <div className="p-3 rounded-md border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200">
              {pipelineError}
            </div>
          )}

          {pipelineResult && (
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                <div className="text-xs font-medium text-slate-800 dark:text-slate-200">
                  {pipelineResult.ok ? 'Verified by C++20 attoc' : 'Diagnostics Reported'} ·{' '}
                  <span className="font-mono text-slate-500 dark:text-slate-400">
                    {pipelineResult.inspection.tokenCount} tokens · {pipelineResult.inspection.durationMs}ms
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onApplyCode(pipelineResult.code, pipelineResult.inspection)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium whitespace-nowrap shrink-0"
                >
                  Apply to Editor
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>

              <div className="space-y-2">
                {pipelineResult.trace.map((step) => (
                  <div
                    key={step.step}
                    className="p-2.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {step.step}. {step.agentName}
                      </span>
                      <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-400">
                        {step.status === 'warning' ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                        ) : (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        )}
                        <span>{step.status}</span>
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      {step.summary}
                    </p>
                  </div>
                ))}
              </div>

              <div>
                <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Pipeline Output (.atto)
                </div>
                <pre className="p-3 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto">
                  {pipelineResult.code}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
