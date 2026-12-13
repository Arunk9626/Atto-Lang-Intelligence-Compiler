import { useEffect, useState } from 'react';
import { BookOpen, Download, FileText } from 'lucide-react';
import {
  LEARNING_GUIDE_SECTIONS,
  downloadLearningGuidePdf,
  downloadTextDocumentPdf,
} from '../lib/learningGuidePdf';
import type { RepoFile } from '../types/atto';

interface ArchitectureDocsPanelProps {
  files: RepoFile[];
}

const LEARNING_GUIDE_ID = '__learning_guide__';

export function ArchitectureDocsPanel({ files }: ArchitectureDocsPanelProps) {
  const docFiles = files.filter((f) => f.group === 'docs' || f.group === 'build');
  const [selectedPath, setSelectedPath] = useState<string>(LEARNING_GUIDE_ID);
  const [content, setContent] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);

  useEffect(() => {
    if (!selectedPath || selectedPath === LEARNING_GUIDE_ID) return;
    setLoading(true);
    fetch(`/api/files/content?path=${encodeURIComponent(selectedPath)}`)
      .then((r) => r.json())
      .then((d) => setContent(d.content || d.error || ''))
      .catch(() => setContent('Failed to load document.'))
      .finally(() => setLoading(false));
  }, [selectedPath]);

  const isLearningGuide = selectedPath === LEARNING_GUIDE_ID;

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Top Help & Learning PDF Download Banner */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-white">
            <BookOpen className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            <span>Help Document &amp; Learning Guide — Atto-Lang Intelligence Compiler</span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Step-by-step AttoLang syntax lessons, C++20 compiler CLI flags, LLVM 18 IR reference, and diagnostics guide.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => downloadLearningGuidePdf()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium transition-colors"
          >
            <Download className="w-4 h-4" />
            Download Learning PDF Guide
          </button>

          {!isLearningGuide && content && (
            <button
              type="button"
              onClick={() =>
                downloadTextDocumentPdf(selectedPath, content, selectedPath.split('/').pop() || 'doc')
              }
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Export Active Doc (.pdf)
            </button>
          )}
        </div>
      </div>

      {/* Main Reader Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <aside className="lg:col-span-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-3">
          <div className="space-y-1">
            <div className="px-2 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
              Help Document
            </div>
            <button
              type="button"
              onClick={() => setSelectedPath(LEARNING_GUIDE_ID)}
              className={`w-full text-left px-2.5 py-2 rounded text-xs flex items-center gap-2 transition-colors ${
                isLearningGuide
                  ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-medium'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Learning Guide (PDF Ready)</span>
            </button>
          </div>

          <div className="space-y-1 border-t border-slate-200 dark:border-slate-800 pt-2">
            <div className="px-2 py-1 text-xs font-semibold text-slate-700 dark:text-slate-300">
              Specifications &amp; Build Files
            </div>
            {docFiles.map((file) => (
              <button
                key={file.path}
                type="button"
                onClick={() => setSelectedPath(file.path)}
                className={`w-full text-left px-2.5 py-2 rounded text-xs flex items-center gap-2 transition-colors truncate ${
                  selectedPath === file.path
                    ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-medium'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                <FileText className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{file.path}</span>
              </button>
            ))}
          </div>
        </aside>

        <section className="lg:col-span-9 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          {isLearningGuide ? (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div>
                  <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                    Atto-Lang Intelligence Compiler — Learning &amp; Help Guide
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Covers .atto syntax, C++20 compiler CLI, LLVM IR, and Multi-Agent workflow
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => downloadLearningGuidePdf()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 text-xs font-medium hover:bg-indigo-100 dark:hover:bg-indigo-900/60"
                >
                  <Download className="w-3.5 h-3.5" />
                  Save as PDF
                </button>
              </div>

              <div className="space-y-6">
                {LEARNING_GUIDE_SECTIONS.map((section) => (
                  <article
                    key={section.id}
                    className="rounded-md border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-5 space-y-3"
                  >
                    <div>
                      <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {section.title}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {section.summary}
                      </p>
                    </div>

                    {section.paragraphs.map((p, idx) => (
                      <p
                        key={idx}
                        className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed"
                      >
                        {p}
                      </p>
                    ))}

                    {section.bullets && (
                      <ul className="space-y-1.5 font-mono text-[11px] text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded p-3">
                        {section.bullets.map((b, idx) => (
                          <li key={idx}>{b}</li>
                        ))}
                      </ul>
                    )}

                    {section.code && (
                      <div className="rounded border border-slate-200 dark:border-slate-800 overflow-hidden">
                        {section.codeTitle && (
                          <div className="px-3 py-1.5 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 text-[11px] font-mono text-slate-600 dark:text-slate-400">
                            {section.codeTitle}
                          </div>
                        )}
                        <pre className="p-3 bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto leading-relaxed">
                          {section.code}
                        </pre>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3 mb-4">
                <h1 className="text-base font-semibold text-slate-900 dark:text-slate-100 font-mono">
                  {selectedPath}
                </h1>
                {!loading && content && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadTextDocumentPdf(
                        selectedPath,
                        content,
                        selectedPath.split('/').pop() || 'doc',
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download PDF
                  </button>
                )}
              </div>
              {loading ? (
                <div className="text-xs text-slate-500 dark:text-slate-400">Loading file...</div>
              ) : (
                <pre className="text-xs font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed overflow-x-auto">
                  {content}
                </pre>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
