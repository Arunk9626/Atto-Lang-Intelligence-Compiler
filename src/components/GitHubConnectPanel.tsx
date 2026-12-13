import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  KeyRound,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  UploadCloud,
  AlertCircle,
} from 'lucide-react';
import { isTrustedOAuthOrigin } from '../lib/oauthOrigin';
import type { GitHubAuthStatus, GitHubPushResult, GitHubRepo } from '../types/atto';

interface GitHubConnectPanelProps {
  activeFilePath: string;
  activeFileContent: string;
}

export function GitHubConnectPanel({
  activeFilePath,
  activeFileContent,
}: GitHubConnectPanelProps) {
  const [status, setStatus] = useState<GitHubAuthStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [copiedCallback, setCopiedCallback] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [reposLoading, setReposLoading] = useState(false);
  const [selectedRepoFullName, setSelectedRepoFullName] = useState<string>('');
  const [targetBranch, setTargetBranch] = useState<string>('main');
  const [commitMessage, setCommitMessage] = useState<string>(
    'feat: sync Atto-Lang Intelligence Compiler (C++20, LLVM IR, Docs)',
  );
  const [includeActiveBuffer, setIncludeActiveBuffer] = useState<boolean>(true);

  const [newRepoName, setNewRepoName] = useState<string>('atto-lang-intelligence-compiler');
  const [newRepoDesc, setNewRepoDesc] = useState<string>(
    'Atto-Lang Intelligence Compiler — C++20 compiler, LLVM IR generator, and multi-agent Web IDE',
  );
  const [newRepoPrivate, setNewRepoPrivate] = useState<boolean>(false);
  const [creatingRepo, setCreatingRepo] = useState(false);

  const [pushing, setPushing] = useState(false);
  const [pushResult, setPushResult] = useState<GitHubPushResult | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const browserCallbackUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/auth/callback`
      : status?.callbackUrl || '/auth/callback';

  const fetchRepos = useCallback(async () => {
    setReposLoading(true);
    setActionError(null);
    try {
      const res = await fetch('/api/github/repos', { credentials: 'include' });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to load GitHub repositories.');
      }
      const list = (data.repos || []) as GitHubRepo[];
      setRepos(list);
      if (list.length > 0) {
        const preferred =
          list.find((r) => r.name.toLowerCase().includes('atto')) || list[0];
        setSelectedRepoFullName((prev) =>
          prev && list.some((r) => r.fullName === prev) ? prev : preferred.fullName,
        );
        setTargetBranch(preferred.defaultBranch || 'main');
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to fetch repositories.');
    } finally {
      setReposLoading(false);
    }
  }, []);

  const refreshAuthStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const res = await fetch('/api/auth/status', { credentials: 'include' });
      const data = (await res.json()) as GitHubAuthStatus;
      setStatus(data);
      setAvatarFailed(false);
      if (data.connected) {
        await fetchRepos();
      } else {
        setRepos([]);
      }
    } catch {
      setStatus(null);
    } finally {
      setStatusLoading(false);
    }
  }, [fetchRepos]);

  useEffect(() => {
    refreshAuthStatus();
  }, [refreshAuthStatus]);

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (popupRef.current && event.source !== popupRef.current) return;
      const payload = event.data as { type?: string; error?: string } | null;
      if (!payload?.type) return;

      if (payload.type === 'OAUTH_AUTH_SUCCESS') {
        if (pollTimerRef.current) {
          window.clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        popupRef.current = null;
        setConnecting(false);
        setAuthError(null);
        refreshAuthStatus();
      } else if (payload.type === 'OAUTH_AUTH_ERROR') {
        if (pollTimerRef.current) {
          window.clearInterval(pollTimerRef.current);
          pollTimerRef.current = null;
        }
        popupRef.current = null;
        setConnecting(false);
        setAuthError(payload.error || 'GitHub authentication failed.');
      }
    }

    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [refreshAuthStatus]);

  async function handleConnectGitHub() {
    setAuthError(null);
    setConnecting(true);
    try {
      const resp = await fetch('/api/auth/url', { credentials: 'include' });
      const data = (await resp.json()) as { url?: string; error?: string };
      if (!resp.ok || !data.url) {
        throw new Error(data.error || 'Unable to start GitHub OAuth flow.');
      }

      const popup = window.open(data.url, 'oauth_popup', 'width=600,height=700');
      if (!popup) {
        setConnecting(false);
        setAuthError(
          'Popup window was blocked by the browser. Allow popups for this site and click Connect GitHub again.',
        );
        return;
      }

      popupRef.current = popup;
      if (pollTimerRef.current) {
        window.clearInterval(pollTimerRef.current);
      }
      pollTimerRef.current = window.setInterval(() => {
        if (popupRef.current?.closed) {
          if (pollTimerRef.current) {
            window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          popupRef.current = null;
          setConnecting(false);
          refreshAuthStatus();
        }
      }, 500);
    } catch (err) {
      setConnecting(false);
      setAuthError(err instanceof Error ? err.message : 'GitHub connection failed.');
    }
  }

  async function handleDisconnect() {
    setActionError(null);
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
      setStatus((prev) => (prev ? { ...prev, connected: false, user: null } : null));
      setRepos([]);
      setPushResult(null);
    } catch {
      setActionError('Failed to disconnect GitHub session.');
    }
  }

  async function handleCreateRepo(e: React.FormEvent) {
    e.preventDefault();
    if (!newRepoName.trim()) return;
    setCreatingRepo(true);
    setActionError(null);
    try {
      const res = await fetch('/api/github/repos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          name: newRepoName.trim(),
          description: newRepoDesc.trim(),
          private: newRepoPrivate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Repository creation failed.');
      }
      const created = data.repo as GitHubRepo;
      setRepos((prev) => [created, ...prev.filter((r) => r.fullName !== created.fullName)]);
      setSelectedRepoFullName(created.fullName);
      setTargetBranch(created.defaultBranch || 'main');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not create repository.');
    } finally {
      setCreatingRepo(false);
    }
  }

  async function handlePushWorkspace(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedRepoFullName) return;
    setPushing(true);
    setActionError(null);
    setPushResult(null);
    try {
      const activeScratch =
        includeActiveBuffer && activeFilePath.endsWith('.atto')
          ? { path: activeFilePath, content: activeFileContent }
          : undefined;

      const res = await fetch('/api/github/push', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          fullName: selectedRepoFullName,
          branch: targetBranch.trim() || 'main',
          commitMessage: commitMessage.trim() || 'feat: sync Atto-Lang Intelligence Compiler',
          activeScratch,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Push to GitHub failed.');
      }
      setPushResult(data as GitHubPushResult);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed pushing workspace.');
    } finally {
      setPushing(false);
    }
  }

  function handleCopyCallback() {
    navigator.clipboard?.writeText(browserCallbackUrl).then(() => {
      setCopiedCallback(true);
      window.setTimeout(() => setCopiedCallback(false), 1800);
    });
  }

  const selectedRepoObj = repos.find((r) => r.fullName === selectedRepoFullName) || null;

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Header & Connection Status */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
              <FolderGit2 className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              <span>GitHub Repository Sync — Atto-Lang Intelligence Compiler</span>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Connect your GitHub account via OAuth 2.0 to create a repository and push the C++20 compiler, LLVM IR generator, language specification, and `.atto` modules directly from the workbench.
            </p>
          </div>

          {status?.connected && status.user ? (
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                {!avatarFailed && status.user.avatarUrl ? (
                  <img
                    src={status.user.avatarUrl}
                    alt={status.user.login}
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarFailed(true)}
                    className="w-6 h-6 rounded object-cover"
                  />
                ) : (
                  <div className="w-6 h-6 rounded bg-indigo-600 text-white text-xs font-semibold flex items-center justify-center">
                    {status.user.login.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="text-xs leading-tight">
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    {status.user.name || status.user.login}
                  </div>
                  <a
                    href={status.user.htmlUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400"
                  >
                    @{status.user.login}
                  </a>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
              >
                <LogOut className="w-3.5 h-3.5" />
                Disconnect
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleConnectGitHub}
              disabled={connecting || statusLoading}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-xs font-medium transition-colors"
            >
              <FolderGit2 className="w-4 h-4" />
              {connecting ? 'Waiting for GitHub...' : 'Connect GitHub'}
            </button>
          )}
        </div>

        {authError && (
          <div className="mt-4 p-3 rounded-md border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{authError}</span>
          </div>
        )}

        {(!status?.connected || !status?.configured) && (
          <div className="mt-5 p-4 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-3 text-xs">
            <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
              <KeyRound className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>GitHub OAuth App Configuration</span>
              <span className="font-mono font-normal text-slate-500 dark:text-slate-400">
                {status?.configured ? '· Secrets detected' : '· Secrets required in Settings > Secrets'}
              </span>
            </div>
            <p className="text-slate-600 dark:text-slate-400 leading-relaxed">
              Register a GitHub OAuth App under <strong>GitHub Settings &rarr; Developer settings &rarr; OAuth Apps</strong> with the exact Authorization callback URL below, then add <code className="font-mono text-slate-900 dark:text-slate-100">GITHUB_CLIENT_ID</code> and <code className="font-mono text-slate-900 dark:text-slate-100">GITHUB_CLIENT_SECRET</code> in AI Studio <strong>Settings &gt; Secrets</strong>.
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
              <code className="font-mono text-slate-800 dark:text-slate-200 break-all">
                {browserCallbackUrl}
              </code>
              <button
                type="button"
                onClick={handleCopyCallback}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <Copy className="w-3 h-3" />
                {copiedCallback ? 'Copied' : 'Copy URL'}
              </button>
            </div>
          </div>
        )}
      </div>

      {actionError && (
        <div className="p-3.5 rounded-md border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{actionError}</span>
        </div>
      )}

      {status?.connected && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Create Repository + Existing Repo List */}
          <div className="lg:col-span-5 space-y-6">
            <form
              onSubmit={handleCreateRepo}
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
            >
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <Plus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>Create GitHub Repository</span>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Repository Name
                </label>
                <input
                  type="text"
                  value={newRepoName}
                  onChange={(e) => setNewRepoName(e.target.value)}
                  placeholder="atto-lang-intelligence-compiler"
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Description
                </label>
                <input
                  type="text"
                  value={newRepoDesc}
                  onChange={(e) => setNewRepoDesc(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newRepoPrivate}
                  onChange={(e) => setNewRepoPrivate(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
                />
                <Lock className="w-3.5 h-3.5 text-slate-500" />
                <span>Create as private repository</span>
              </label>

              <button
                type="submit"
                disabled={creatingRepo || !newRepoName.trim()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:bg-slate-800 dark:hover:bg-slate-200 disabled:opacity-50 text-xs font-medium transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                {creatingRepo ? 'Creating Repository...' : 'Create Repository'}
              </button>
            </form>

            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900 dark:text-white">
                  Your Repositories (<span className="tabular-nums">{repos.length}</span>)
                </span>
                <button
                  type="button"
                  onClick={fetchRepos}
                  disabled={reposLoading}
                  className="inline-flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${reposLoading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
              </div>

              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {repos.length === 0 && !reposLoading ? (
                  <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
                    No repositories found. Create one above to push the compiler source.
                  </p>
                ) : (
                  repos.map((repo) => {
                    const selected = repo.fullName === selectedRepoFullName;
                    return (
                      <div
                        key={repo.id}
                        className={`py-2.5 flex items-center justify-between gap-2 ${
                          selected ? 'text-indigo-700 dark:text-indigo-300' : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedRepoFullName(repo.fullName);
                            setTargetBranch(repo.defaultBranch || 'main');
                          }}
                          className="text-left flex-1 min-w-0"
                        >
                          <div className="text-xs font-mono font-medium truncate">
                            {repo.fullName}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {repo.isPrivate ? 'Private' : 'Public'} · branch {repo.defaultBranch}
                          </div>
                        </button>
                        <a
                          href={repo.htmlUrl}
                          target="_blank"
                          rel="noreferrer"
                          aria-label={`Open ${repo.fullName} on GitHub`}
                          className="p-1 text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 shrink-0"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Right: Push Workspace Form */}
          <form
            onSubmit={handlePushWorkspace}
            className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 flex flex-col justify-between"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                  <UploadCloud className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <span>Push Compiler Workspace to GitHub</span>
                </div>
                {selectedRepoObj && (
                  <a
                    href={selectedRepoObj.htmlUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-mono text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    {selectedRepoObj.fullName}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Target Repository
                  </label>
                  <select
                    value={selectedRepoFullName}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSelectedRepoFullName(val);
                      const found = repos.find((r) => r.fullName === val);
                      if (found) setTargetBranch(found.defaultBranch || 'main');
                    }}
                    className="w-full px-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="">Select repository...</option>
                    {repos.map((r) => (
                      <option key={r.id} value={r.fullName}>
                        {r.fullName}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Target Branch
                  </label>
                  <div className="relative">
                    <GitBranch className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={targetBranch}
                      onChange={(e) => setTargetBranch(e.target.value)}
                      className="w-full pl-8 pr-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Commit Message
                </label>
                <div className="relative">
                  <GitCommitHorizontal className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={commitMessage}
                    onChange={(e) => setCommitMessage(e.target.value)}
                    className="w-full pl-8 pr-3 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {activeFilePath.endsWith('.atto') && (
                <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeActiveBuffer}
                    onChange={(e) => setIncludeActiveBuffer(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>
                    Include active editor buffer (<code className="font-mono">{activeFilePath}</code>)
                  </span>
                </label>
              )}

              <div className="p-4 rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs text-slate-600 dark:text-slate-400 space-y-1.5">
                <div className="font-medium text-slate-800 dark:text-slate-200">
                  Included Compiler Artifacts
                </div>
                <ul className="list-disc pl-4 space-y-1 font-mono text-[11px]">
                  <li>compiler/include/atto/* &amp; compiler/src/* (Lexer, Parser, AST, LLVMIRGenerator)</li>
                  <li>compiler/tests/test_compiler.cpp &amp; compiler/Makefile</li>
                  <li>CMakeLists.txt &amp; .github/workflows/ci.yml</li>
                  <li>docs/LANGUAGE_SPEC_v0.1.md &amp; docs/TECHNICAL_ARCHITECTURE.md</li>
                  <li>examples/*.atto + active Workbench buffer</li>
                </ul>
              </div>

              {pushResult && (
                <div className="p-4 rounded-md border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-900 dark:text-emerald-200 space-y-1.5">
                  <div className="flex items-center gap-2 font-semibold">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      Pushed <span className="tabular-nums">{pushResult.filesCount}</span> files to{' '}
                      <code className="font-mono">{pushResult.branch}</code>
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 font-mono text-[11px]">
                    <span>Commit: {pushResult.commitSha.slice(0, 10)}</span>
                    <a
                      href={pushResult.commitUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 underline font-sans font-medium"
                    >
                      View Commit on GitHub
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end">
              <button
                type="submit"
                disabled={pushing || !selectedRepoFullName}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-medium transition-colors"
              >
                <UploadCloud className="w-4 h-4" />
                {pushing ? 'Pushing Commits...' : 'Push Workspace to GitHub'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
