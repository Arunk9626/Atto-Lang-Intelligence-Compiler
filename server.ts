import express from 'express';
import cookieParser from 'cookie-parser';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import dotenv from 'dotenv';
import { GoogleGenAI, Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteSessionToken,
  getRedirectUri,
  getSessionToken,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveSessionToken,
} from './server/oauthHelpers.ts';

dotenv.config();

const execFileAsync = promisify(execFile);
const ROOT_DIR = process.cwd();
const COMPILER_DIR = path.join(ROOT_DIR, 'compiler');
const ATTOC_BIN = path.join(COMPILER_DIR, 'build', 'attoc');
const ATTO_TESTS_BIN = path.join(COMPILER_DIR, 'build', 'atto_tests');
const PORT = Number(process.env.PORT || 3000);

interface CompilerDiagnostic {
  severity: 'error' | 'warning' | 'note';
  code: string;
  message: string;
  file: string;
  line: number;
  column: number;
  endLine: number;
  endColumn: number;
}

interface CompilerInspectResult {
  ok: boolean;
  compiler: string;
  file: string;
  tokenCount: number;
  errorCount: number;
  durationMs: number;
  llvmBitcodeSupported?: boolean;
  llvmIr?: string;
  tokens: Array<{
    kind: string;
    lexeme: string;
    literal: string;
    line: number;
    column: number;
    endLine: number;
    endColumn: number;
  }>;
  ast: Record<string, unknown> | null;
  diagnostics: CompilerDiagnostic[];
}

interface AgentProfile {
  id: 'lexer' | 'parser' | 'typechecker' | 'llvm';
  name: string;
  role: string;
  focus: string;
  capabilities: string[];
  systemInstruction: string;
}

const AGENTS: AgentProfile[] = [
  {
    id: 'lexer',
    name: 'Lexer Agent',
    role: 'Token & Lexical Scanner',
    focus: 'Token streams, identifiers, numeric/string literals, escape sequences, comments, and ATTO-E1xxx lexical diagnostics',
    capabilities: ['Analyze token spans', 'Debug ATTO-E1xxx lexical errors', 'Spot invalid tokens & escapes'],
    systemInstruction:
      'You are the AttoLang Lexer Agent. Your specialty is lexical analysis in compiler/src/Lexer.cpp and Token.cpp. ' +
      'Inspect the real C++20 attoc token stream and ATTO-E1xxx diagnostics (unterminated strings, nested /* */ comments, unexpected characters, number literals). ' +
      'Collaborate concisely with the other engineering agents—focus strictly on lexical structure and token-level observations first, without duplicating downstream parser/LLVM work unless fixing a lexical token bug. ' +
      'If you propose corrected .atto code, wrap it in a ```atto fenced block.',
  },
  {
    id: 'parser',
    name: 'Parser Agent',
    role: 'AST & Syntax Engineer',
    focus: 'Recursive-descent grammar (app, import, struct, fn, let/const, if/else, while), operator precedence, and ATTO-E2xxx syntax repair',
    capabilities: ['Debug ATTO-E2xxx syntax errors', 'Refactor AST declarations', 'Enforce Spec v0.1 grammar'],
    systemInstruction:
      'You are the AttoLang Parser Agent. Your specialty is the recursive-descent parser in compiler/src/Parser.cpp and Ast.hpp. ' +
      'Implemented Milestone 2 grammar: app "Name", import mod.sub, struct/class with typed fields and fn methods, async/fn name(p: Type) -> RetType { ... }, let/const declarations, if/else, while, return, arrays [a,b]. ' +
      'Build directly on the Lexer Agent\'s findings and the real attoc AST/diagnostics. Fix syntax errors or refactor AST structure cleanly. ' +
      'Whenever providing refactored or debugged .atto code, output a complete valid ```atto fenced block.',
  },
  {
    id: 'typechecker',
    name: 'Typechecker Agent',
    role: 'Semantic & Type Analyst',
    focus: 'Static type annotations (Void, Int, Float, Bool, String, generics), const/let mutability, struct fields, and signature consistency',
    capabilities: ['Verify parameter & return types', 'Check const mutability', 'Enforce type-safe refactoring'],
    systemInstruction:
      'You are the AttoLang Typechecker Agent (Milestone 3–4 Semantic & Type System). ' +
      'Analyze the .atto AST and any refactored code from the Parser Agent for type mismatches, missing return values, invalid field/method access, const reassignment, or generic arity issues. ' +
      'Note honestly that C++20 static typechecking is scheduled for Milestones 3–4 while providing exact static type verification and a type-safe ```atto fenced block if changes are needed.',
  },
  {
    id: 'llvm',
    name: 'LLVM CodeGen Agent',
    role: 'IR Lowering & Optimization',
    focus: 'C++20 LLVMIRGenerator (.ll SSA output), LLVM 18 opaque pointers, struct ABI layout, and IR optimization',
    capabilities: ['Audit emitted LLVM IR', 'Analyze struct & call ABI', 'Suggest zero-overhead refactors'],
    systemInstruction:
      'You are the AttoLang LLVM CodeGen Agent. AttoLang now includes a C++20 LLVMIRGenerator (compiler/src/LLVMIRGenerator.cpp) that emits textual LLVM 18 IR (.ll) with opaque pointers (ptr), struct types, string globals, and runtime ABI calls (atto_rt_*). ' +
      'Inspect the real emitted LLVM IR when provided, audit SSA values, control-flow blocks, GEP offsets, or optimization opportunities, and note honestly that binary bitcode (.bc) and native linking require CMake -DATTO_ENABLE_LLVM=ON.',
  },
];

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY is not configured in server environment.');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function runAttocInspect(code: string, filename = 'scratch.atto'): Promise<CompilerInspectResult> {
  if (code.length > 65536) {
    throw new Error('Source input exceeds 64 KB limit.');
  }
  if (!fs.existsSync(ATTOC_BIN)) {
    throw new Error('C++20 compiler binary (compiler/build/attoc) is not built.');
  }

  const safeName = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_') || 'scratch.atto';
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'attoc-'));
  const tmpFile = path.join(tmpDir, safeName.endsWith('.atto') ? safeName : `${safeName}.atto`);
  const started = performance.now();

  try {
    fs.writeFileSync(tmpFile, code, 'utf8');
    let stdout = '';
    try {
      const res = await execFileAsync(ATTOC_BIN, ['--json', tmpFile], {
        timeout: 5000,
        maxBuffer: 2 * 1024 * 1024,
      });
      stdout = res.stdout;
    } catch (execErr: unknown) {
      const errObj = execErr as { code?: number; stdout?: string; stderr?: string; message?: string };
      // attoc exits with code 2 when syntax/lexical diagnostics have errors, while still emitting valid JSON on stdout.
      if (errObj.stdout && errObj.stdout.trim().startsWith('{')) {
        stdout = errObj.stdout;
      } else {
        throw new Error(errObj.stderr || errObj.message || 'attoc execution failed');
      }
    }

    const parsed = JSON.parse(stdout) as Omit<CompilerInspectResult, 'durationMs'>;
    return {
      ...parsed,
      file: safeName,
      durationMs: Math.round((performance.now() - started) * 100) / 100,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function extractAttoCodeBlock(markdown: string): string | null {
  const match = markdown.match(/```(?:atto|attolang)?\s*\n([\s\S]*?)```/i);
  return match ? match[1].trim() : null;
}

const ALLOWED_PREFIXES = ['examples/', 'compiler/', 'docs/', '.github/workflows/'];
const ALLOWED_EXACT = new Set(['CMakeLists.txt']);

function isAllowedRepoPath(relPath: string): boolean {
  const normalized = path.posix.normalize(relPath).replace(/^\/+/, '');
  if (normalized.includes('..') || normalized.includes('/build/')) {
    return false;
  }
  if (ALLOWED_EXACT.has(normalized)) {
    return true;
  }
  return ALLOWED_PREFIXES.some((prefix) => normalized.startsWith(prefix));
}

function listFilesRecursive(dir: string, baseRel: string): Array<{ path: string; name: string; group: string; size: number }> {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results: Array<{ path: string; name: string; group: string; size: number }> = [];
  for (const entry of entries) {
    if (entry.name === 'build' || entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    const rel = path.posix.join(baseRel, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full, rel));
    } else if (entry.isFile()) {
      const stat = fs.statSync(full);
      const group = rel.startsWith('examples/')
        ? 'examples'
        : rel.startsWith('docs/')
          ? 'docs'
          : rel.startsWith('compiler/')
            ? 'compiler'
            : 'build';
      results.push({ path: rel, name: entry.name, group, size: stat.size });
    }
  }
  return results;
}

const GITHUB_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const GITHUB_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const GITHUB_SCOPE = 'read:user repo';

const BASE_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/',
};

const STATE_COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: 'none' as const,
  path: '/auth/callback',
};

function collectWorkspaceFilesForGitHub(): Array<{ path: string; content: string }> {
  const listed = [
    ...listFilesRecursive(path.join(ROOT_DIR, 'examples'), 'examples'),
    ...listFilesRecursive(path.join(ROOT_DIR, 'compiler'), 'compiler'),
    ...listFilesRecursive(path.join(ROOT_DIR, 'docs'), 'docs'),
    ...listFilesRecursive(path.join(ROOT_DIR, '.github'), '.github'),
  ];
  if (fs.existsSync(path.join(ROOT_DIR, 'CMakeLists.txt'))) {
    listed.push({ path: 'CMakeLists.txt', name: 'CMakeLists.txt', group: 'build', size: 0 });
  }
  return listed
    .filter((f) => isAllowedRepoPath(f.path))
    .map((f) => ({
      path: f.path,
      content: fs.readFileSync(path.join(ROOT_DIR, f.path), 'utf8'),
    }));
}

async function githubFetch(token: string, apiPath: string, init?: RequestInit): Promise<Response> {
  return fetch(`https://api.github.com${apiPath}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'User-Agent': 'Atto-Lang-Intelligence-Compiler',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init?.headers || {}),
    },
  });
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '512kb' }));
  app.use(cookieParser());

  app.get('/api/health', async (_req, res) => {
    let version = 'unavailable';
    const attocExists = fs.existsSync(ATTOC_BIN);
    const testsExist = fs.existsSync(ATTO_TESTS_BIN);
    if (attocExists) {
      try {
        const out = await execFileAsync(ATTOC_BIN, ['--version'], { timeout: 3000 });
        version = out.stdout.trim();
      } catch {
        version = 'error';
      }
    }
    res.json({
      ok: attocExists,
      attocBuilt: attocExists,
      testsBuilt: testsExist,
      version,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.get('/api/files', (_req, res) => {
    const files = [
      ...listFilesRecursive(path.join(ROOT_DIR, 'examples'), 'examples'),
      ...listFilesRecursive(path.join(ROOT_DIR, 'compiler'), 'compiler'),
      ...listFilesRecursive(path.join(ROOT_DIR, 'docs'), 'docs'),
      ...listFilesRecursive(path.join(ROOT_DIR, '.github'), '.github'),
    ];
    if (fs.existsSync(path.join(ROOT_DIR, 'CMakeLists.txt'))) {
      const stat = fs.statSync(path.join(ROOT_DIR, 'CMakeLists.txt'));
      files.push({ path: 'CMakeLists.txt', name: 'CMakeLists.txt', group: 'build', size: stat.size });
    }
    res.json({ files });
  });

  app.get('/api/files/content', (req, res) => {
    const relPath = String(req.query.path || '');
    if (!relPath || !isAllowedRepoPath(relPath)) {
      res.status(400).json({ error: 'Invalid or restricted repository file path.' });
      return;
    }
    const absPath = path.join(ROOT_DIR, relPath);
    if (!fs.existsSync(absPath) || !fs.statSync(absPath).isFile()) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    const content = fs.readFileSync(absPath, 'utf8');
    res.json({ path: relPath, content });
  });

  app.post('/api/compiler/inspect', async (req, res) => {
    try {
      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      const filename = typeof req.body?.filename === 'string' ? req.body.filename : 'main.atto';
      const result = await runAttocInspect(code, filename);
      res.json(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Compiler inspection failed';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/compiler/tests', async (_req, res) => {
    try {
      if (!fs.existsSync(ATTO_TESTS_BIN)) {
        res.status(404).json({ error: 'Test binary compiler/build/atto_tests not found.' });
        return;
      }
      const started = performance.now();
      let stdout = '';
      let exitCode = 0;
      try {
        const out = await execFileAsync(ATTO_TESTS_BIN, [], { cwd: COMPILER_DIR, timeout: 10000 });
        stdout = out.stdout;
      } catch (err: unknown) {
        const e = err as { code?: number; stdout?: string; stderr?: string; message?: string };
        exitCode = typeof e.code === 'number' ? e.code : 1;
        stdout = e.stdout || e.stderr || e.message || '';
      }
      const lines = stdout.split(/\r?\n/);
      const tests = lines
        .map((line) => {
          const m = line.match(/^\[(PASS|FAIL)\]\s+(.+?)(?::\s+(.*))?$/);
          if (!m) return null;
          return { passed: m[1] === 'PASS', name: m[2], detail: m[3] || 'ok' };
        })
        .filter((x): x is { passed: boolean; name: string; detail: string } => x !== null);

      res.json({
        ok: exitCode === 0,
        exitCode,
        durationMs: Math.round((performance.now() - started) * 100) / 100,
        tests,
        rawOutput: stdout,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Test execution failed';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/compiler/rebuild', async (_req, res) => {
    try {
      const started = performance.now();
      const out = await execFileAsync('make', ['-C', COMPILER_DIR, 'all'], { timeout: 25000 });
      res.json({
        ok: true,
        durationMs: Math.round((performance.now() - started) * 100) / 100,
        stdout: out.stdout,
        stderr: out.stderr,
      });
    } catch (err: unknown) {
      const e = err as { stdout?: string; stderr?: string; message?: string };
      res.status(500).json({
        ok: false,
        error: e.stderr || e.message || 'Rebuild failed',
        stdout: e.stdout || '',
      });
    }
  });

  app.get('/api/agents', (_req, res) => {
    res.json({
      agents: AGENTS.map(({ id, name, role, focus, capabilities }) => ({
        id,
        name,
        role,
        focus,
        capabilities,
      })),
    });
  });

  app.post('/api/agents/chat', async (req, res) => {
    try {
      const agentId = String(req.body?.agentId || 'parser');
      const message = String(req.body?.message || '').trim();
      const code = typeof req.body?.code === 'string' ? req.body.code : '';
      const filename = typeof req.body?.filename === 'string' ? req.body.filename : 'main.atto';

      if (!message) {
        res.status(400).json({ error: 'Prompt message is required.' });
        return;
      }

      const agent = AGENTS.find((a) => a.id === agentId);
      if (!agent) {
        res.status(400).json({ error: `Unknown agent: ${agentId}` });
        return;
      }

      const inspection = code ? await runAttocInspect(code, filename) : null;
      const ai = getGeminiClient();

      const promptParts = [
        `Active File: ${filename}`,
        code ? `Source Code:\n\`\`\`atto\n${code}\n\`\`\`` : 'Source Code: (empty)',
        inspection
          ? `Real C++20 attoc Inspection:\n- ok: ${inspection.ok}\n- tokens: ${inspection.tokenCount}\n- errors: ${inspection.errorCount}\n- diagnostics: ${JSON.stringify(inspection.diagnostics)}\n- astSummary: ${JSON.stringify(inspection.ast).slice(0, 2000)}`
          : '',
        `User Request: ${message}`,
      ]
        .filter(Boolean)
        .join('\n\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: promptParts,
        config: {
          systemInstruction: agent.systemInstruction,
        },
      });

      const reply = response.text || '';
      const suggestedCode = extractAttoCodeBlock(reply);

      res.json({
        agentId: agent.id,
        agentName: agent.name,
        reply,
        suggestedCode,
        inspection,
      });
    } catch (err: unknown) {
      const status = (err as { statusCode?: number; status?: number })?.statusCode ||
        (err as { status?: number })?.status ||
        500;
      const msg = err instanceof Error ? err.message : 'Agent request failed';
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: msg });
    }
  });

  app.post('/api/agents/collaborate', async (req, res) => {
    const message = String(req.body?.message || '').trim();
    const mode = req.body?.mode === 'refactor' ? 'refactor' : 'debug';
    const code = typeof req.body?.code === 'string' ? req.body.code : '';
    const filename = typeof req.body?.filename === 'string' ? req.body.filename : 'main.atto';
    const requestedParticipants = Array.isArray(req.body?.participants)
      ? req.body.participants.map(String)
      : [];
    const history = Array.isArray(req.body?.history)
      ? req.body.history.slice(-10) as Array<{ speaker: string; text: string }>
      : [];

    if (!message) {
      res.status(400).json({ error: 'Collaboration message is required.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let closed = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        closed = true;
      }
    });

    const sendEvent = (event: string, payload: unknown) => {
      if (closed) return;
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const ai = getGeminiClient();

      // Determine participating agents in compiler pipeline order, respecting @mentions or selected toggles
      const mentionedIds = AGENTS.filter((a) =>
        new RegExp(`@${a.id}\\b`, 'i').test(message),
      ).map((a) => a.id);

      const activeAgents = mentionedIds.length > 0
        ? AGENTS.filter((a) => mentionedIds.includes(a.id))
        : requestedParticipants.length > 0
          ? AGENTS.filter((a) => requestedParticipants.includes(a.id))
          : AGENTS;

      if (activeAgents.length === 0) {
        sendEvent('error', { error: 'Select at least one engineering agent to collaborate.' });
        res.end();
        return;
      }

      // Run real C++20 attoc compiler baseline before agents speak
      let workingCode = code;
      let workingInspection = workingCode ? await runAttocInspect(workingCode, filename) : null;
      if (workingInspection) {
        sendEvent('compiler_check', {
          file: filename,
          ok: workingInspection.ok,
          tokenCount: workingInspection.tokenCount,
          errorCount: workingInspection.errorCount,
          durationMs: workingInspection.durationMs,
          diagnostics: workingInspection.diagnostics,
        });
      }

      const roundTranscript: Array<{ agentName: string; role: string; text: string }> = [];

      for (const agent of activeAgents) {
        if (closed) break;

        sendEvent('agent_start', {
          agentId: agent.id,
          agentName: agent.name,
          role: agent.role,
        });

        const priorRoomContext = history.length > 0
          ? `Previous Room Messages:\n${history.map((h) => `[${h.speaker}]: ${h.text.slice(0, 600)}`).join('\n\n')}`
          : '';

        const currentRoundContext = roundTranscript.length > 0
          ? `Findings from Earlier Agents in This Collaboration Round:\n${roundTranscript
              .map((r) => `[${r.agentName} (${r.role})]:\n${r.text}`)
              .join('\n\n---\n\n')}`
          : 'You are the first specialist speaking in this collaboration round.';

        const tokenSample = workingInspection
          ? workingInspection.tokens
              .slice(0, 45)
              .map((t) => `${t.line}:${t.column} ${t.kind}(${t.lexeme || 'EOF'})`)
              .join(', ')
          : '';

        const compilerSummary = workingInspection
          ? [
              `Real C++20 attoc Inspection for ${filename}:`,
              `- ok: ${workingInspection.ok}`,
              `- tokenCount: ${workingInspection.tokenCount}`,
              `- errorCount: ${workingInspection.errorCount}`,
              `- diagnostics: ${JSON.stringify(workingInspection.diagnostics)}`,
              agent.id === 'lexer' ? `- tokenStream (first 45): ${tokenSample}` : '',
              agent.id !== 'lexer' ? `- ast: ${JSON.stringify(workingInspection.ast).slice(0, 2200)}` : '',
              agent.id === 'llvm' && workingInspection.llvmIr
                ? `- emittedLLVMIR (.ll):\n\`\`\`llvm\n${workingInspection.llvmIr.slice(0, 2500)}\n\`\`\``
                : '',
            ]
              .filter(Boolean)
              .join('\n')
          : 'No active .atto snippet provided.';

        const prompt = [
          `Collaboration Mode: ${mode.toUpperCase()} (${mode === 'debug' ? 'Find and fix bugs cleanly' : 'Improve structure, types, and code quality while keeping behavior intact'})`,
          `User Request: ${message}`,
          `Current Working AttoLang Snippet (${filename}):\n\`\`\`atto\n${workingCode}\n\`\`\``,
          compilerSummary,
          priorRoomContext,
          currentRoundContext,
          `Respond concisely as ${agent.name} (${agent.role}). Address the other agents directly when handing off or confirming/refining their work. Keep prose tight and technical (2–4 short paragraphs or bullet points max), and include a \`\`\`atto fenced code block only if you are proposing fixed or refactored code.`,
        ]
          .filter(Boolean)
          .join('\n\n');

        const stream = await ai.models.generateContentStream({
          model: 'gemini-4-hydrogen',
          contents: prompt,
          config: {
            systemInstruction: agent.systemInstruction,
          },
        });

        let fullText = '';
        for await (const chunk of stream) {
          if (closed) break;
          const delta = chunk.text || '';
          if (delta) {
            fullText += delta;
            sendEvent('agent_delta', {
              agentId: agent.id,
              delta,
            });
          }
        }

        if (closed) break;

        const suggestedCode = extractAttoCodeBlock(fullText);
        let verification: {
          ok: boolean;
          errorCount: number;
          tokenCount: number;
          durationMs: number;
          diagnostics: CompilerDiagnostic[];
          inspection: CompilerInspectResult;
        } | null = null;

        if (suggestedCode) {
          const check = await runAttocInspect(suggestedCode, filename);
          verification = {
            ok: check.ok,
            errorCount: check.errorCount,
            tokenCount: check.tokenCount,
            durationMs: check.durationMs,
            diagnostics: check.diagnostics,
            inspection: check,
          };
          // Pass verified or updated snippet forward so downstream Typechecker / LLVM agents inspect the new code
          workingCode = suggestedCode;
          workingInspection = check;
        }

        roundTranscript.push({
          agentName: agent.name,
          role: agent.role,
          text: fullText,
        });

        sendEvent('agent_done', {
          agentId: agent.id,
          agentName: agent.name,
          text: fullText,
          suggestedCode,
          verification,
        });
      }

      sendEvent('done', { completed: true });
      res.end();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Multi-agent collaboration failed';
      sendEvent('error', { error: msg });
      res.end();
    }
  });

  app.post('/api/agents/pipeline', async (req, res) => {
    try {
      const goal = String(req.body?.goal || '').trim();
      const currentCode = typeof req.body?.currentCode === 'string' ? req.body.currentCode : '';
      if (!goal) {
        res.status(400).json({ error: 'Pipeline goal is required.' });
        return;
      }

      const ai = getGeminiClient();
      const parserAgent = AGENTS.find((a) => a.id === 'parser')!;
      const typeAgent = AGENTS.find((a) => a.id === 'typechecker')!;
      const llvmAgent = AGENTS.find((a) => a.id === 'llvm')!;

      const trace: Array<{
        step: number;
        agentId: string;
        agentName: string;
        status: 'completed' | 'repaired' | 'warning';
        summary: string;
        detail?: string;
      }> = [];

      // Step 1: Parser Agent designs & synthesizes AST-valid .atto structure
      const archResp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Goal: ${goal}\nExisting code:\n${currentCode || '(none)'}\nPlan the AttoLang structs and functions using Milestone 2 grammar.`,
        config: {
          systemInstruction: parserAgent.systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              appName: { type: Type.STRING },
              structs: { type: Type.ARRAY, items: { type: Type.STRING } },
              functions: { type: Type.ARRAY, items: { type: Type.STRING } },
              notes: { type: Type.STRING },
            },
          },
        },
      });
      const planJson = archResp.text || '{}';
      trace.push({
        step: 1,
        agentId: 'parser',
        agentName: 'Parser Agent',
        status: 'completed',
        summary: 'Planned AttoLang Spec v0.1 declarations and AST layout.',
        detail: planJson,
      });

      // Step 2: Typechecker Agent synthesizes typed .atto code
      const synthResp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Goal: ${goal}\nAST Plan: ${planJson}\nWrite valid, strongly-typed AttoLang (.atto) code inside a \`\`\`atto block. Use app "...", fn name(p: Type) -> RetType { ... }, and let/const with explicit types.`,
        config: {
          systemInstruction: typeAgent.systemInstruction,
        },
      });
      let generatedCode = extractAttoCodeBlock(synthResp.text || '') || (synthResp.text || '').trim();
      trace.push({
        step: 2,
        agentId: 'typechecker',
        agentName: 'Typechecker Agent',
        status: 'completed',
        summary: `Synthesized ${generatedCode.split('\n').length} lines of typed .atto source.`,
      });

      // Step 3: Real C++20 attoc compiler verification
      let inspect = await runAttocInspect(generatedCode, 'pipeline.atto');
      trace.push({
        step: 3,
        agentId: 'lexer',
        agentName: 'C++20 attoc Compiler Gate',
        status: inspect.ok ? 'completed' : 'warning',
        summary: inspect.ok
          ? `Real C++20 lexer & parser verified 0 errors (${inspect.tokenCount} tokens in ${inspect.durationMs}ms).`
          : `attoc reported ${inspect.errorCount} real lexical/syntax error(s). Triggering Parser Agent repair.`,
        detail: inspect.diagnostics.length > 0 ? JSON.stringify(inspect.diagnostics) : undefined,
      });

      // Step 4: Auto-repair loop if attoc failed
      if (!inspect.ok) {
        const repairResp = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `The C++20 attoc compiler reported these real errors:\n${JSON.stringify(inspect.diagnostics, null, 2)}\n\nBroken code:\n\`\`\`atto\n${generatedCode}\n\`\`\`\nFix all syntax errors so it parses cleanly with attoc and return the fixed code in a \`\`\`atto block.`,
          config: {
            systemInstruction: parserAgent.systemInstruction,
          },
        });
        const repaired = extractAttoCodeBlock(repairResp.text || '');
        if (repaired) {
          generatedCode = repaired;
          inspect = await runAttocInspect(generatedCode, 'pipeline.atto');
          trace.push({
            step: 4,
            agentId: 'parser',
            agentName: 'Parser Agent Repair',
            status: inspect.ok ? 'repaired' : 'warning',
            summary: inspect.ok
              ? `Repaired code and re-verified with attoc (${inspect.tokenCount} tokens, 0 errors).`
              : `Re-checked with attoc: ${inspect.errorCount} error(s) remain.`,
            detail: inspect.diagnostics.length > 0 ? JSON.stringify(inspect.diagnostics) : undefined,
          });
        }
      }

      // Step 5: LLVM CodeGen Agent review summary
      const reviewResp = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Review this verified .atto program and its real AST/token metrics:\nCode:\n\`\`\`atto\n${generatedCode}\n\`\`\`\nattoc ok=${inspect.ok}, tokens=${inspect.tokenCount}, errors=${inspect.errorCount}.\nGive a 2-sentence engineering summary covering AST structure and Milestone 5 LLVM lowering readiness.`,
        config: {
          systemInstruction: llvmAgent.systemInstruction,
        },
      });
      trace.push({
        step: trace.length + 1,
        agentId: 'llvm',
        agentName: 'LLVM CodeGen Agent',
        status: 'completed',
        summary: (reviewResp.text || '').trim(),
      });

      res.json({
        ok: inspect.ok,
        code: generatedCode,
        inspection: inspect,
        trace,
      });
    } catch (err: unknown) {
      const status = (err as { statusCode?: number; status?: number })?.statusCode ||
        (err as { status?: number })?.status ||
        500;
      const msg = err instanceof Error ? err.message : 'Pipeline execution failed';
      res.status(status >= 400 && status < 600 ? status : 500).json({ error: msg });
    }
  });

  // --- GitHub OAuth 2.0 & Repository Sync ---
  app.get('/api/auth/url', (_req, res) => {
    const clientId = process.env['GITHUB_CLIENT_ID'];
    if (!clientId) {
      res.status(500).json({ error: 'GITHUB_CLIENT_ID is not configured in Settings > Secrets.' });
      return;
    }
    const { state, nonce } = createOAuthState();
    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...STATE_COOKIE_BASE,
      maxAge: 10 * 60 * 1000,
    });
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: getRedirectUri('/auth/callback'),
      response_type: 'code',
      scope: GITHUB_SCOPE,
      state,
    });
    res.json({ url: `${GITHUB_AUTHORIZE_URL}?${params.toString()}` });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, STATE_COOKIE_BASE);

    if (error || !code || !consumeOAuthState(state, stateNonce)) {
      res.status(400).type('html').send(renderOAuthCallbackHtml(false, error || 'Invalid OAuth state'));
      return;
    }

    try {
      const tokenResp = await fetch(GITHUB_TOKEN_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: process.env['GITHUB_CLIENT_ID'] || '',
          client_secret: process.env['GITHUB_CLIENT_SECRET'] || '',
          code,
          redirect_uri: getRedirectUri('/auth/callback'),
        }),
      });

      const tokenData = (await tokenResp.json()) as { access_token?: string; error?: string; error_description?: string };
      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error_description || tokenData.error || 'Token exchange failed');
      }

      const sessionId = crypto.randomBytes(32).toString('hex');
      saveSessionToken(sessionId, tokenData.access_token);
      res.cookie(SESSION_COOKIE_NAME, sessionId, {
        ...BASE_COOKIE_OPTIONS,
        maxAge: 7 * 24 * 60 * 60 * 1000,
      });
      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error('GitHub OAuth callback error:', err);
      res.status(500).type('html').send(renderOAuthCallbackHtml(false, 'Token exchange failed'));
    }
  });

  app.get('/api/auth/status', async (req, res) => {
    const configured = Boolean(process.env['GITHUB_CLIENT_ID'] && process.env['GITHUB_CLIENT_SECRET']);
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const token = getSessionToken(sid);
    if (!token) {
      res.json({
        connected: false,
        configured,
        callbackUrl: getRedirectUri('/auth/callback'),
        user: null,
      });
      return;
    }

    try {
      const userResp = await githubFetch(token, '/user');
      if (!userResp.ok) {
        deleteSessionToken(sid);
        res.json({
          connected: false,
          configured,
          callbackUrl: getRedirectUri('/auth/callback'),
          user: null,
        });
        return;
      }
      const u = (await userResp.json()) as {
        login: string;
        name: string | null;
        avatar_url: string;
        html_url: string;
      };
      res.json({
        connected: true,
        configured,
        callbackUrl: getRedirectUri('/auth/callback'),
        user: {
          login: u.login,
          name: u.name,
          avatarUrl: u.avatar_url,
          htmlUrl: u.html_url,
        },
      });
    } catch {
      res.json({
        connected: false,
        configured,
        callbackUrl: getRedirectUri('/auth/callback'),
        user: null,
      });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    deleteSessionToken(sid);
    res.clearCookie(SESSION_COOKIE_NAME, BASE_COOKIE_OPTIONS);
    res.json({ ok: true });
  });

  app.get('/api/github/repos', async (req, res) => {
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const token = getSessionToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Not connected to GitHub.' });
      return;
    }
    try {
      const ghRes = await githubFetch(token, '/user/repos?sort=updated&per_page=30&affiliation=owner,collaborator');
      const data = await ghRes.json();
      if (!ghRes.ok) {
        res.status(ghRes.status).json({ error: data?.message || 'Failed to fetch repositories' });
        return;
      }
      const repos = (Array.isArray(data) ? data : []).map((r: {
        id: number;
        name: string;
        full_name: string;
        private: boolean;
        default_branch: string;
        html_url: string;
        description: string | null;
      }) => ({
        id: r.id,
        name: r.name,
        fullName: r.full_name,
        isPrivate: r.private,
        defaultBranch: r.default_branch || 'main',
        htmlUrl: r.html_url,
        description: r.description,
      }));
      res.json({ repos });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'GitHub API error' });
    }
  });

  app.post('/api/github/repos', async (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const token = getSessionToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Not connected to GitHub.' });
      return;
    }

    const name = String(req.body?.name || 'atto-lang-intelligence-compiler').trim();
    const description = String(
      req.body?.description || 'Atto-Lang Intelligence Compiler — C++20 compiler, LLVM IR generator, and multi-agent Web IDE',
    ).trim();
    const isPrivate = Boolean(req.body?.private);

    if (!/^[a-zA-Z0-9._-]+$/.test(name)) {
      res.status(400).json({ error: 'Invalid repository name.' });
      return;
    }

    try {
      const createRes = await githubFetch(token, '/user/repos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          description,
          private: isPrivate,
          auto_init: true,
        }),
      });
      const data = await createRes.json();
      if (!createRes.ok) {
        res.status(createRes.status).json({ error: data?.message || 'Failed to create repository' });
        return;
      }
      res.json({
        repo: {
          id: data.id,
          name: data.name,
          fullName: data.full_name,
          isPrivate: data.private,
          defaultBranch: data.default_branch || 'main',
          htmlUrl: data.html_url,
          description: data.description,
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'GitHub create repo error' });
    }
  });

  app.post('/api/github/push', async (req, res) => {
    if (!isAllowedRequestOrigin(req.headers.origin)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
    const token = getSessionToken(sid);
    if (!token) {
      res.status(401).json({ error: 'Not connected to GitHub.' });
      return;
    }

    const fullName = String(req.body?.fullName || '').trim();
    const branch = String(req.body?.branch || 'main').trim();
    const commitMessage = String(
      req.body?.commitMessage || 'feat: sync Atto-Lang Intelligence Compiler (C++20, LLVM IR, Docs)',
    ).trim();
    const activeScratch = req.body?.activeScratch as { path?: string; content?: string } | undefined;

    if (!/^[a-zA-Z0-9._-]+\/[a-zA-Z0-9._-]+$/.test(fullName)) {
      res.status(400).json({ error: 'Invalid repository owner/name.' });
      return;
    }

    try {
      const files = collectWorkspaceFilesForGitHub();
      if (activeScratch?.path && typeof activeScratch.content === 'string') {
        const cleanPath = path.posix.normalize(activeScratch.path).replace(/^\/+/, '');
        if (!cleanPath.includes('..') && cleanPath.endsWith('.atto')) {
          const existingIdx = files.findIndex((f) => f.path === cleanPath);
          if (existingIdx >= 0) {
            files[existingIdx].content = activeScratch.content;
          } else {
            files.push({ path: cleanPath, content: activeScratch.content });
          }
        }
      }

      // Check existing branch ref
      const refRes = await githubFetch(token, `/repos/${fullName}/git/ref/heads/${encodeURIComponent(branch)}`);
      let parentSha: string | null = null;
      let baseTreeSha: string | null = null;

      if (refRes.ok) {
        const refData = (await refRes.json()) as { object?: { sha?: string } };
        parentSha = refData.object?.sha || null;
        if (parentSha) {
          const commitRes = await githubFetch(token, `/repos/${fullName}/git/commits/${parentSha}`);
          if (commitRes.ok) {
            const commitData = (await commitRes.json()) as { tree?: { sha?: string } };
            baseTreeSha = commitData.tree?.sha || null;
          }
        }
      } else if (refRes.status === 409 || refRes.status === 404) {
        // Empty repo bootstrap with README.md via Contents API
        const readmeContent = Buffer.from(
          '# Atto-Lang Intelligence Compiler\n\nOne Language. Multiple Platforms.\n\nC++20 compiler frontend (`Lexer`, `Parser`, `AST`), `LLVMIRGenerator`, and multi-agent Web IDE.\n',
          'utf8',
        ).toString('base64');
        const bootRes = await githubFetch(token, `/repos/${fullName}/contents/README.md`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            message: 'chore: initialize Atto-Lang Intelligence Compiler repository',
            content: readmeContent,
            branch,
          }),
        });
        if (!bootRes.ok) {
          const bootErr = await bootRes.json().catch(() => ({}));
          throw new Error(bootErr?.message || 'Failed to initialize empty repository branch');
        }
        const newRefRes = await githubFetch(token, `/repos/${fullName}/git/ref/heads/${encodeURIComponent(branch)}`);
        const newRefData = (await newRefRes.json()) as { object?: { sha?: string } };
        parentSha = newRefData.object?.sha || null;
        if (parentSha) {
          const commitRes = await githubFetch(token, `/repos/${fullName}/git/commits/${parentSha}`);
          const commitData = (await commitRes.json()) as { tree?: { sha?: string } };
          baseTreeSha = commitData.tree?.sha || null;
        }
      }

      if (!parentSha || !baseTreeSha) {
        throw new Error(`Could not resolve target branch '${branch}' in ${fullName}.`);
      }

      // Create blobs and tree entries
      const treeEntries: Array<{ path: string; mode: string; type: string; sha: string }> = [];
      for (const f of files) {
        const blobRes = await githubFetch(token, `/repos/${fullName}/git/blobs`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            content: f.content,
            encoding: 'utf-8',
          }),
        });
        const blobData = (await blobRes.json()) as { sha?: string; message?: string };
        if (!blobRes.ok || !blobData.sha) {
          throw new Error(blobData.message || `Failed creating blob for ${f.path}`);
        }
        treeEntries.push({
          path: f.path,
          mode: '100644',
          type: 'blob',
          sha: blobData.sha,
        });
      }

      const treeRes = await githubFetch(token, `/repos/${fullName}/git/trees`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          base_tree: baseTreeSha,
          tree: treeEntries,
        }),
      });
      const treeData = (await treeRes.json()) as { sha?: string; message?: string };
      if (!treeRes.ok || !treeData.sha) {
        throw new Error(treeData.message || 'Failed to create Git tree');
      }

      const commitCreateRes = await githubFetch(token, `/repos/${fullName}/git/commits`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: commitMessage,
          tree: treeData.sha,
          parents: [parentSha],
        }),
      });
      const newCommit = (await commitCreateRes.json()) as { sha?: string; html_url?: string; message?: string };
      if (!commitCreateRes.ok || !newCommit.sha) {
        throw new Error(newCommit.message || 'Failed to create Git commit');
      }

      const updateRefRes = await githubFetch(token, `/repos/${fullName}/git/refs/heads/${encodeURIComponent(branch)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sha: newCommit.sha }),
      });
      if (!updateRefRes.ok) {
        const refErr = await updateRefRes.json().catch(() => ({}));
        throw new Error(refErr?.message || 'Failed to update branch ref');
      }

      res.json({
        ok: true,
        commitSha: newCommit.sha,
        commitUrl: `https://github.com/${fullName}/commit/${newCommit.sha}`,
        filesCount: treeEntries.length,
        branch,
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'GitHub push failed' });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.join(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Atto-Lang Intelligence Compiler server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AttoLang server:', err);
  process.exit(1);
});
