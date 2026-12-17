import { useMemo, useState } from 'react';
import { Check, CheckCircle2, Copy, Database, Download, Sparkles, Type, Wrench } from 'lucide-react';
import { auditNamingConventions, generateSampleDataset, type NamingViolation } from '../../lib/schemaAnalysis';
import type { CaseStyle, NamingConventionConfig, RelationshipDef, SqlDialect, TableDef } from '../../types/schema';

interface NamingSampleModuleProps {
  projectName: string;
  dialect: SqlDialect;
  tables: TableDef[];
  relationships: RelationshipDef[];
  namingConfig: NamingConventionConfig;
  onUpdateNamingConfig: (config: NamingConventionConfig) => void;
  onApplyNamingFix: (violations: NamingViolation[]) => void;
  onRecordExport: (fileName: string, content: string, format: 'SQL' | 'JSON' | 'CSV') => void;
}

export function NamingSampleModule({
  projectName,
  dialect,
  tables,
  relationships,
  namingConfig,
  onUpdateNamingConfig,
  onApplyNamingFix,
  onRecordExport,
}: NamingSampleModuleProps) {
  const [subTab, setSubTab] = useState<'naming' | 'sample'>('naming');
  const [rowCount, setRowCount] = useState(5);
  const [seedNonce, setSeedNonce] = useState(0);
  const [outputFormat, setOutputFormat] = useState<'sql' | 'json' | 'csv'>('sql');
  const [selectedTableName, setSelectedTableName] = useState<string>(tables[0]?.name || '');
  const [copied, setCopied] = useState(false);

  const violations = useMemo(
    () => auditNamingConventions(tables, namingConfig),
    [tables, namingConfig]
  );

  const sampleData = useMemo(() => {
    void seedNonce;
    return generateSampleDataset(tables, relationships, rowCount, dialect);
  }, [tables, relationships, rowCount, dialect, seedNonce]);

  const activeTableName = sampleData.byTable[selectedTableName] ? selectedTableName : tables[0]?.name || '';
  const activeRows = sampleData.byTable[activeTableName] || [];

  const formattedOutput = useMemo(() => {
    if (outputFormat === 'sql') return sampleData.sqlInserts;
    if (outputFormat === 'json') return JSON.stringify(sampleData.byTable, null, 2);
    // CSV for active table
    const tbl = tables.find((t) => t.name === activeTableName);
    if (!tbl || activeRows.length === 0) return '';
    const cols = tbl.columns.map((c) => c.name);
    const lines = [cols.join(',')];
    for (const r of activeRows) {
      lines.push(cols.map((c) => `"${String(r[c] ?? '').replace(/"/g, '""')}"`).join(','));
    }
    return lines.join('\n');
  }, [outputFormat, sampleData, tables, activeTableName, activeRows]);

  const slug = projectName.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'schema';

  return (
    <div className="h-full flex flex-col bg-slate-50 dark:bg-slate-950">
      <div className="px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('naming')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
              subTab === 'naming'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Type className="w-3.5 h-3.5" />
            Naming Convention Manager ({violations.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('sample')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium cursor-pointer ${
              subTab === 'sample'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Database className="w-3.5 h-3.5" />
            Sample Data Generator
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-6">
        {subTab === 'naming' ? (
          <>
            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Naming Standards Configuration
