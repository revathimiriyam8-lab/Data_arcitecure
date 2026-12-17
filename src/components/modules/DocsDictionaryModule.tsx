import { useMemo, useState } from 'react';
import { BookOpen, Check, Copy, Download, Search, Table as TableIcon } from 'lucide-react';
import { generateDataDictionaryCSV, generateSchemaMarkdown } from '../../lib/schemaAnalysis';
import type { RelationshipDef, SqlDialect, TableDef } from '../../types/schema';

interface DocsDictionaryModuleProps {
  projectName: string;
  description: string;
  dialect: SqlDialect;
  tables: TableDef[];
  relationships: RelationshipDef[];
  onRecordExport: (fileName: string, content: string, format: 'Markdown' | 'CSV' | 'HTML' | 'JSON') => void;
}

export function DocsDictionaryModule({
  projectName,
  description,
  dialect,
  tables,
  relationships,
  onRecordExport,
}: DocsDictionaryModuleProps) {
  const [subTab, setSubTab] = useState<'dictionary' | 'docs'>('dictionary');
  const [search, setSearch] = useState('');
  const [tableFilter, setTableFilter] = useState('all');
  const [copiedMd, setCopiedMd] = useState(false);

  const dictionaryRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const rows: Array<{
      tableName: string;
      columnName: string;
      typeStr: string;
      keys: string;
      nullable: string;
      defaultVal: string;
      comment: string;
    }> = [];

    for (const t of tables) {
      if (tableFilter !== 'all' && t.id !== tableFilter) continue;
      for (const c of t.columns) {
        if (
          q &&
          !t.name.toLowerCase().includes(q) &&
          !c.name.toLowerCase().includes(q) &&
          !(c.comment || '').toLowerCase().includes(q)
        ) {
          continue;
        }
        rows.push({
          tableName: t.name,
          columnName: c.name,
          typeStr: c.length ? `${c.dataType}(${c.length})` : c.dataType,
          keys: [c.isPrimaryKey ? 'PK' : '', c.isForeignKey ? 'FK' : '', c.isUnique ? 'UQ' : '']
            .filter(Boolean)
            .join(' · ') || '—',
          nullable: c.isNullable ? 'NULL' : 'NOT NULL',
          defaultVal: c.defaultValue || '—',
          comment: c.comment || '—',
        });
      }
    }
    return rows;
  }, [tables, search, tableFilter]);

  const markdownDoc = useMemo(
    () => generateSchemaMarkdown(projectName, description, dialect, tables, relationships),
    [projectName, description, dialect, tables, relationships]
  );

  const csvData = useMemo(() => generateDataDictionaryCSV(tables), [tables]);

  const slug = projectName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'schema';

  const escapeHtml = (val: string) =>
    val
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const exportHtmlSpec = () => {
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(projectName)} — Schema Documentation</title><style>body{font-family:system-ui,sans-serif;max-width:960px;margin:40px auto;padding:0 20px;color:#0f172a;line-height:1.6}table{width:100%;border-collapse:collapse;margin:16px 0 32px}th,td{border:1px solid #e2e8f0;padding:8px 12px;text-align:left;font-size:13px}th{background:#f8fafc}code{font-family:monospace;background:#f1f5f9;padding:2px 5px;border-radius:4px}</style></head><body><h1>${escapeHtml(projectName)}</h1><p>${escapeHtml(description)}</p><p><strong>Dialect:</strong> ${escapeHtml(dialect.toUpperCase())} | <strong>Tables:</strong> ${tables.length} | <strong>Relationships:</strong> ${relationships.length}</p>${tables
      .map(
        (t) =>
          `<h2>${escapeHtml(t.name)}</h2><p>${escapeHtml(t.comment || '')}</p><table><thead><tr><th>Column</th><th>Type</th><th>Keys</th><th>Nullable</th><th>Default</th><th>Comment</th></tr></thead><tbody>${t.columns
            .map(
              (c) =>
                `<tr><td><code>${escapeHtml(c.name)}</code></td><td><code>${escapeHtml(c.length ? `${c.dataType}(${c.length})` : c.dataType)}</code></td><td>${
                  [c.isPrimaryKey ? 'PK' : '', c.isForeignKey ? 'FK' : '', c.isUnique ? 'UQ' : ''].filter(Boolean).join(', ') || '—'
                }</td><td>${c.isNullable ? 'YES' : 'NO'}</td><td>${escapeHtml(c.defaultValue || '—')}</td><td>${escapeHtml(c.comment || '—')}</td></tr>`
            )
            .join('')}</tbody></table>`
      )
      .join('')}</body></html>`;
    onRecordExport(`${slug}_spec.html`, html, 'HTML');
  };

  return (
    <div className="h-full flex flex-col bg-slate-50 dark:bg-slate-950">
      <div className="px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('dictionary')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
              subTab === 'dictionary'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <TableIcon className="w-3.5 h-3.5" />
            Data Dictionary
          </button>
          <button
            type="button"
            onClick={() => setSubTab('docs')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
              subTab === 'docs'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Schema Documentation
          </button>
        </div>

        <div className="flex items-center gap-2">
          {subTab === 'dictionary' ? (
            <button
              type="button"
              onClick={() => onRecordExport(`${slug}_dictionary.csv`, csvData, 'CSV')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV Dictionary
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(markdownDoc);
                  setCopiedMd(true);
                  setTimeout(() => setCopiedMd(false), 1800);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
              >
                {copiedMd ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                Copy Markdown
              </button>
              <button
                type="button"
                onClick={() => onRecordExport(`${slug}_docs.md`, markdownDoc, 'Markdown')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export .MD
              </button>
              <button
                type="button"
                onClick={exportHtmlSpec}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export .HTML
              </button>
            </>
          )}
        </div>
      </div>

      {subTab === 'dictionary' ? (
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-56 max-w-sm">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter columns, tables, descriptions..."
                className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
              />
            </div>
            <select
              value={tableFilter}
              onChange={(e) => setTableFilter(e.target.value)}
              className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
            >
