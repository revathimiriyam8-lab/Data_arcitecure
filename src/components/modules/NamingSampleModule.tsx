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
                  </h2>
                  <p className="text-xs text-slate-500">
                    Define casing, pluralization, key patterns, and index prefixes enforced across your schema.
                  </p>
                </div>
                {violations.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onApplyNamingFix(violations)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    Auto-Fix All ({violations.length})
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Table Casing</label>
                  <select
                    value={namingConfig.tableCase}
                    onChange={(e) =>
                      onUpdateNamingConfig({ ...namingConfig, tableCase: e.target.value as CaseStyle })
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  >
                    <option value="snake_case">snake_case</option>
                    <option value="camelCase">camelCase</option>
                    <option value="PascalCase">PascalCase</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Table Pluralization</label>
                  <select
                    value={namingConfig.tablePlural}
                    onChange={(e) =>
                      onUpdateNamingConfig({
                        ...namingConfig,
                        tablePlural: e.target.value as NamingConventionConfig['tablePlural'],
                      })
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="plural">Plural (customers, orders)</option>
                    <option value="singular">Singular (customer, order)</option>
                    <option value="any">Any</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Column Casing</label>
                  <select
                    value={namingConfig.columnCase}
                    onChange={(e) =>
                      onUpdateNamingConfig({ ...namingConfig, columnCase: e.target.value as CaseStyle })
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  >
                    <option value="snake_case">snake_case</option>
                    <option value="camelCase">camelCase</option>
                    <option value="PascalCase">PascalCase</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Primary Key Pattern</label>
                  <select
                    value={namingConfig.pkPattern}
                    onChange={(e) =>
                      onUpdateNamingConfig({
                        ...namingConfig,
                        pkPattern: e.target.value as NamingConventionConfig['pkPattern'],
                      })
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  >
                    <option value="id">id</option>
                    <option value="{table}_id">{'{table}_id'}</option>
                    <option value="pk_{table}">{'pk_{table}'}</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Index Prefix</label>
                  <input
                    type="text"
                    value={namingConfig.indexPrefix}
                    onChange={(e) => onUpdateNamingConfig({ ...namingConfig, indexPrefix: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>

                <div>
                  <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">Unique Index Prefix</label>
                  <input
                    type="text"
                    value={namingConfig.uniquePrefix}
                    onChange={(e) => onUpdateNamingConfig({ ...namingConfig, uniquePrefix: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  />
                </div>
              </div>
            </section>

            <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Convention Audit Results
                </h3>
              </div>
              {violations.length === 0 ? (
                <div className="p-6 flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  All tables, columns, and indexes conform to your configured naming rules.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                        <th className="py-2.5 px-4 font-medium whitespace-nowrap">Target</th>
                        <th className="py-2.5 px-4 font-medium whitespace-nowrap">Current Name</th>
                        <th className="py-2.5 px-4 font-medium whitespace-nowrap">Suggested</th>
                        <th className="py-2.5 px-4 font-medium">Rule</th>
                        <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Fix</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {violations.map((v) => (
                        <tr key={v.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                          <td className="py-2.5 px-4 uppercase font-mono text-[11px] text-slate-500 whitespace-nowrap">{v.targetType}</td>
                          <td className="py-2.5 px-4 font-mono text-rose-600 dark:text-rose-400 whitespace-nowrap">{v.currentName}</td>
                          <td className="py-2.5 px-4 font-mono text-emerald-700 dark:text-emerald-400 whitespace-nowrap">{v.suggestedName}</td>
                          <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">{v.rule}</td>
                          <td className="py-2.5 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => onApplyNamingFix([v])}
                              className="px-2.5 py-1 rounded bg-slate-900 dark:bg-emerald-600 text-white font-medium cursor-pointer"
                            >
                              Apply
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        ) : (
          <section className="space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Rows per Table
                  </label>
                  <select
                    value={rowCount}
                    onChange={(e) => setRowCount(Number(e.target.value))}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  >
                    <option value={5}>5 rows</option>
                    <option value={15}>15 rows</option>
                    <option value={30}>30 rows</option>
                    <option value={50}>50 rows</option>
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Preview Table
                  </label>
                  <select
                    value={activeTableName}
                    onChange={(e) => setSelectedTableName(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 font-mono"
                  >
                    {tables.map((t) => (
                      <option key={t.id} value={t.name}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Export Format
                  </label>
                  <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                    {(['sql', 'json', 'csv'] as const).map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => setOutputFormat(fmt)}
                        className={`px-2.5 py-1 rounded text-xs font-mono uppercase cursor-pointer ${
                          outputFormat === fmt
                            ? 'bg-emerald-600 text-white'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSeedNonce((n) => n + 1)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                  Regenerate
                </button>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(formattedOutput);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  Copy
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onRecordExport(
                      `${slug}_seed.${outputFormat}`,
                      formattedOutput,
                      outputFormat === 'sql' ? 'SQL' : outputFormat === 'json' ? 'JSON' : 'CSV'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download .{outputFormat.toUpperCase()}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Tabular Preview */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold">{activeTableName} Preview</span>
                  <span className="text-[11px] text-slate-500">FK values linked to parent rows</span>
                </div>
                <div className="overflow-x-auto max-h-96">
                  {activeRows.length === 0 ? (
                    <p className="p-6 text-xs text-slate-500 text-center">No columns in selected table.</p>
                  ) : (
                    <table className="w-full text-left text-[11px] font-mono border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500">
                          {Object.keys(activeRows[0]).map((col) => (
                            <th key={col} className="py-2 px-3 whitespace-nowrap">
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {activeRows.map((row, idx) => (
                          <tr key={idx}>
                            {Object.values(row).map((val, vi) => (
                              <td key={vi} className="py-1.5 px-3 whitespace-nowrap text-slate-700 dark:text-slate-300">
                                {String(val)}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>

              {/* Script Output */}
              <div className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden flex flex-col">
                <div className="px-4 py-2.5 border-b border-slate-800 bg-slate-900 text-xs font-mono text-slate-300">
                  Generated {outputFormat.toUpperCase()} Output
                </div>
                <pre className="p-4 text-[11px] font-mono text-emerald-200 overflow-auto max-h-96 leading-relaxed">
                  {formattedOutput}
                </pre>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
