import { useMemo, useState } from 'react';
import { Copy, Check, Download, GitCompare, History, Plus, RotateCcw } from 'lucide-react';
import { compareSchemas } from '../../lib/schemaAnalysis';
import type { RelationshipDef, SchemaProject, SchemaVersion, SqlDialect, TableDef } from '../../types/schema';

interface VersionsCompareModuleProps {
  project: SchemaProject;
  allProjects: SchemaProject[];
  dialect: SqlDialect;
  onSaveVersion: (label: string, note: string) => void;
  onRestoreVersion: (version: SchemaVersion) => void;
  onExportMigration: (fileName: string, sql: string) => void;
}

export function VersionsCompareModule({
  project,
  allProjects,
  dialect,
  onSaveVersion,
  onRestoreVersion,
  onExportMigration,
}: VersionsCompareModuleProps) {
  const [label, setLabel] = useState(`v1.${project.versions.length}.0`);
  const [note, setNote] = useState('');
  const [compareSource, setCompareSource] = useState<string>(
    project.versions[0] ? `ver:${project.versions[0].id}` : ''
  );
  const [copiedSql, setCopiedSql] = useState(false);

  const baseTables: TableDef[] = useMemo(() => {
    if (!compareSource) return [];
    if (compareSource.startsWith('ver:')) {
      const id = compareSource.slice(4);
      return project.versions.find((v) => v.id === id)?.tables || [];
    }
    if (compareSource.startsWith('proj:')) {
      const id = compareSource.slice(5);
      return allProjects.find((p) => p.id === id)?.tables || [];
    }
    return [];
  }, [compareSource, project.versions, allProjects]);

  const diff = useMemo(
    () => compareSchemas(baseTables, project.tables, dialect),
    [baseTables, project.tables, dialect]
  );

  const handleCreateSnapshot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    onSaveVersion(label.trim(), note.trim() || 'Manual architecture checkpoint');
    setLabel(`v1.${project.versions.length + 1}.0`);
    setNote('');
  };

  return (
    <div className="h-full overflow-y-auto p-6 space-y-8 bg-slate-50 dark:bg-slate-950">
      {/* Create Version Snapshot */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
        <div className="flex items-center gap-2 mb-3">
          <History className="w-4 h-4 text-emerald-600" />
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Capture Schema Version Snapshot
          </h2>
        </div>
        <form onSubmit={handleCreateSnapshot} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Version Tag
            </label>
            <input
              type="text"
              required
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="v1.2.0"
              className="w-full px-3 py-1.5 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="md:col-span-6">
            <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
              Release Note
            </label>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Added composite index on orders and payment FK"
              className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="md:col-span-3">
            <button
              type="submit"
              className="w-full py-1.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Save Snapshot
            </button>
          </div>
        </form>
      </section>

      {/* Version History List */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            Saved Version History ({project.versions.length})
          </h2>
          <span className="text-xs text-slate-500">Restore any snapshot safely with Undo support</span>
        </div>
        {project.versions.length === 0 ? (
          <p className="p-6 text-xs text-slate-500 text-center">
            No version snapshots saved yet. Capture your first checkpoint above.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {project.versions.map((ver) => (
              <div
                key={ver.id}
                className="px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/40"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">{ver.label}</span>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {ver.tables.length} tables · {ver.relationships.length} relations
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-mono text-slate-500 tabular-nums">
                      {new Date(ver.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400 mt-0.5">{ver.note}</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCompareSource(`ver:${ver.id}`)}
                    className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-medium cursor-pointer"
                  >
                    Compare with Current
                  </button>
                  <button
                    type="button"
                    onClick={() => onRestoreVersion(ver)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 dark:bg-emerald-600 text-white font-medium cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Restore
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Schema Comparison & Migration Diff */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <GitCompare className="w-4 h-4 text-emerald-600" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Schema Comparison &amp; Migration Diff
              </h2>
              <p className="text-xs text-slate-500">
                Compare a baseline version or another project against your current active draft
              </p>
            </div>
          </div>

          <select
            aria-label="Select baseline schema to compare"
            value={compareSource}
            onChange={(e) => setCompareSource(e.target.value)}
            className="px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 min-w-64"
          >
            <option value="">-- Select baseline version or project --</option>
            {project.versions.length > 0 && (
              <optgroup label="This Project Versions">
                {project.versions.map((v) => (
                  <option key={v.id} value={`ver:${v.id}`}>
                    Version: {v.label} ({v.tables.length} tables)
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Other Workspace Projects">
              {allProjects
                .filter((p) => p.id !== project.id)
                .map((p) => (
                  <option key={p.id} value={`proj:${p.id}`}>
                    Project: {p.name} ({p.tables.length} tables)
                  </option>
                ))}
            </optgroup>
          </select>
        </div>

        {!compareSource ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            Select a baseline version or another project above to compute structural differences.
          </p>
        ) : (
          <div className="space-y-4">
