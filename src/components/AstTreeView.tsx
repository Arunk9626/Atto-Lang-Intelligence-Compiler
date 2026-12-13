import { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';

interface AstTreeViewProps {
  data: unknown;
  label?: string;
  depth?: number;
}

function formatSpan(span: unknown): string | null {
  if (!span || typeof span !== 'object') return null;
  const s = span as Record<string, unknown>;
  if (typeof s.line === 'number' && typeof s.column === 'number') {
    return `${s.line}:${s.column}`;
  }
  return null;
}

export function AstTreeView({ data, label = 'Program', depth = 0 }: AstTreeViewProps) {
  const [expanded, setExpanded] = useState(depth < 3);

  if (data === null || data === undefined) {
    return (
      <div className="flex items-center gap-2 py-0.5 text-xs font-mono text-slate-400 dark:text-slate-500">
        <span className="text-slate-600 dark:text-slate-400">{label}:</span>
        <span>null</span>
      </div>
    );
  }

  if (typeof data !== 'object') {
    return (
      <div className="flex items-center gap-2 py-0.5 text-xs font-mono">
        <span className="text-slate-500 dark:text-slate-400">{label}:</span>
        <span className="text-emerald-700 dark:text-emerald-400">
          {typeof data === 'string' ? `"${data}"` : String(data)}
        </span>
      </div>
    );
  }

  if (Array.isArray(data)) {
    if (data.length === 0) {
      return (
        <div className="flex items-center gap-2 py-0.5 text-xs font-mono text-slate-500 dark:text-slate-400">
          <span>{label}:</span>
          <span>[]</span>
        </div>
      );
    }

    return (
      <div>
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="flex items-center gap-1.5 py-0.5 text-xs font-mono text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400"
        >
          {expanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
          <span>{label}</span>
          <span className="text-slate-400 dark:text-slate-500">[{data.length}]</span>
        </button>
        {expanded && (
          <div className="pl-4 border-l border-slate-200 dark:border-slate-800 ml-1.5">
            {data.map((item, idx) => {
              const itemKind =
                item && typeof item === 'object' && 'kind' in item ? String((item as Record<string, unknown>).kind) : `[${idx}]`;
              return <AstTreeView key={idx} data={item} label={itemKind} depth={depth + 1} />;
            })}
          </div>
        )}
      </div>
    );
  }

  const obj = data as Record<string, unknown>;
  const nodeKind = typeof obj.kind === 'string' ? obj.kind : label;
  const spanStr = formatSpan(obj.span);
  const entries = Object.entries(obj).filter(([k]) => k !== 'kind' && k !== 'span');

  return (
    <div>
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex items-center gap-2 py-0.5 text-xs font-mono text-slate-800 dark:text-slate-200 hover:text-indigo-600 dark:hover:text-indigo-400"
      >
        {expanded ? <ChevronDown className="w-3.5 h-3.5 shrink-0" /> : <ChevronRight className="w-3.5 h-3.5 shrink-0" />}
        <span className="font-semibold text-indigo-700 dark:text-indigo-400">{nodeKind}</span>
        {typeof obj.name === 'string' && obj.name.length > 0 && (
          <span className="text-blue-700 dark:text-blue-300">{obj.name}</span>
        )}
        {spanStr && <span className="text-slate-400 dark:text-slate-500">@{spanStr}</span>}
      </button>
      {expanded && (
        <div className="pl-4 border-l border-slate-200 dark:border-slate-800 ml-1.5">
          {entries.map(([key, val]) => (
            <AstTreeView key={key} data={val} label={key} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}
