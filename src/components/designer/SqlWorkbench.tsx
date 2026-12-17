import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Info,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { generateDDL, validateSchema, validateSqlScript } from '../../lib/sqlEngine';
import { parseSqlDDL } from '../../lib/sqlParser';
import type { RelationshipDef, SqlDialect, TableDef } from '../../types/schema';

interface SqlWorkbenchProps {
  projectName: string;
  dialect: SqlDialect;
  tables: TableDef[];
  relationships: RelationshipDef[];
  onChangeDialect: (dialect: SqlDialect) => void;
  onApplyParsedSql: (tables: TableDef[], relationships: RelationshipDef[], warnings: string[]) => void;
  onRecordExport: (fileName: string, content: string, dialect: SqlDialect) => void;
}

export function SqlWorkbench({
  projectName,
  dialect,
  tables,
  relationships,
  onChangeDialect,
  onApplyParsedSql,
  onRecordExport,
}: SqlWorkbenchProps) {
  const [includeDrop, setIncludeDrop] = useState(false);
  const [includeCreate, setIncludeCreate] = useState(true);
  const [includeIndexes, setIncludeIndexes] = useState(true);
  const [includeAlterFk, setIncludeAlterFk] = useState(true);
  const [includeComments, setIncludeComments] = useState(true);

  const generatedSql = useMemo(
    () =>
      generateDDL(tables, relationships, {
        dialect,
        includeDrop,
        includeCreate,
        includeIndexes,
        includeForeignKeysAsAlter: includeAlterFk,
        includeComments,
      }),
    [tables, relationships, dialect, includeDrop, includeCreate, includeIndexes, includeAlterFk, includeComments]
  );

  const [editorText, setEditorText] = useState(generatedSql);
  const [isDirty, setIsDirty] = useState(false);
  const [copied, setCopied] = useState(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!isDirty) {
      setEditorText(generatedSql);
    }
  }, [generatedSql, isDirty]);

  const syntaxIssues = useMemo(() => validateSqlScript(editorText, dialect), [editorText, dialect]);
  const schemaIssues = useMemo(
    () => validateSchema(tables, relationships, dialect),
    [tables, relationships, dialect]
  );
  const allIssues = [...schemaIssues, ...syntaxIssues];

  const handleCopy = () => {
    navigator.clipboard?.writeText(editorText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    const safeName = projectName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'schema';
    const fileName = `${safeName}.${dialect}.sql`;
    onRecordExport(fileName, editorText, dialect);
  };

  const handleSyncToCanvas = () => {
    const parsed = parseSqlDDL(editorText);
    if (parsed.tables.length === 0) {
      setSyncNotice('No valid CREATE TABLE definitions found to apply to the ER canvas.');
      return;
    }
    onApplyParsedSql(parsed.tables, parsed.relationships, parsed.warnings);
    setIsDirty(false);
    setSyncNotice(`Applied ${parsed.tables.length} tables and ${parsed.relationships.length} relationships to ER canvas.`);
    setTimeout(() => setSyncNotice(null), 3500);
  };

  return (
    <div className="h-full flex flex-col bg-white dark:bg-slate-950">
      {/* SQL Controls Bar */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800">
            {(
              [
                { id: 'postgresql', label: 'PostgreSQL' },
                { id: 'mysql', label: 'MySQL' },
                { id: 'sqlite', label: 'SQLite' },
                { id: 'sqlserver', label: 'SQL Server' },
              ] as const
            ).map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  onChangeDialect(d.id);
                  setIsDirty(false);
                }}
                className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                  dialect === d.id
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {d.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={includeDrop} onChange={(e) => { setIncludeDrop(e.target.checked); setIsDirty(false); }} className="accent-emerald-600" />
              DROP
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={includeCreate} onChange={(e) => { setIncludeCreate(e.target.checked); setIsDirty(false); }} className="accent-emerald-600" />
              CREATE
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={includeAlterFk} onChange={(e) => { setIncludeAlterFk(e.target.checked); setIsDirty(false); }} className="accent-emerald-600" />
              ALTER FK
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={includeIndexes} onChange={(e) => { setIncludeIndexes(e.target.checked); setIsDirty(false); }} className="accent-emerald-600" />
              INDEX
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={includeComments} onChange={(e) => { setIncludeComments(e.target.checked); setIsDirty(false); }} className="accent-emerald-600" />
              COMMENTS
            </label>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {isDirty && (
            <>
              <button
                type="button"
                onClick={handleSyncToCanvas}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Apply SQL to Diagram
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditorText(generatedSql);
                  setIsDirty(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reset
              </button>
            </>
          )}

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
