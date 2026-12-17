import React, { useState } from 'react';
import { FileCode2, FileJson, Plus, Upload, X } from 'lucide-react';
import { DEFAULT_NAMING_CONVENTION, SCHEMA_TEMPLATES } from '../../data/templates';
import { parseImportedProjectJson, parseSqlDDL } from '../../lib/sqlParser';
import { generateId } from '../../lib/storage';
import type { SchemaFolder, SchemaProject, SqlDialect } from '../../types/schema';

interface NewProjectModalProps {
  ownerId: string;
  defaultDialect: SqlDialect;
  folders: SchemaFolder[];
  initialTab?: 'blank' | 'template' | 'sql' | 'json';
  onClose: () => void;
  onCreate: (project: SchemaProject) => Promise<void>;
}

export function NewProjectModal({
  ownerId,
  defaultDialect,
  folders,
  initialTab = 'blank',
  onClose,
  onCreate,
}: NewProjectModalProps) {
  const [tab, setTab] = useState<'blank' | 'template' | 'sql' | 'json'>(initialTab);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [dialect, setDialect] = useState<SqlDialect>(defaultDialect);
  const [folderId, setFolderId] = useState<string>(folders[0]?.id || '');
  const [selectedTemplateId, setSelectedTemplateId] = useState(SCHEMA_TEMPLATES[0].id);
  const [sqlInput, setSqlInput] = useState(
    `CREATE TABLE users (\n  id UUID PRIMARY KEY,\n  email VARCHAR(255) NOT NULL UNIQUE,\n  created_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP\n);\n\nCREATE TABLE projects (\n  id UUID PRIMARY KEY,\n  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,\n  title VARCHAR(160) NOT NULL\n);`
  );
  const [jsonInput, setJsonInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, target: 'sql' | 'json') => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      if (target === 'sql') {
        setSqlInput(content);
        if (!name.trim()) setName(file.name.replace(/\.sql$/i, ''));
      } else {
        setJsonInput(content);
      }
    };
    reader.onerror = () => {
      setError(`Failed to read uploaded file "${file.name}".`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setWarnings([]);
    setBusy(true);
    const now = new Date().toISOString();

    try {
      if (tab === 'blank') {
        if (!name.trim()) throw new Error('Enter a project name.');
        const starterTableId = generateId('tbl');
        const starterPkId = generateId('col');
        const project: SchemaProject = {
          id: generateId('proj'),
          ownerId,
          name: name.trim(),
          description: description.trim() || 'Custom relational database schema.',
          folderId: folderId || null,
          isFavorite: false,
          dialect,
          tables: [
            {
              id: starterTableId,
              name: 'users',
              comment: 'Starter entity table',
              accent: 'emerald',
              position: { x: 120, y: 120 },
              columns: [
                {
                  id: starterPkId,
                  name: 'id',
                  dataType: dialect === 'sqlite' ? 'INT' : 'UUID',
                  isPrimaryKey: true,
                  isForeignKey: false,
                  isUnique: true,
                  isNullable: false,
                },
                {
                  id: generateId('col'),
                  name: 'created_at',
                  dataType: 'TIMESTAMP',
                  isPrimaryKey: false,
                  isForeignKey: false,
                  isUnique: false,
                  isNullable: false,
                  defaultValue: 'CURRENT_TIMESTAMP',
                },
              ],
              indexes: [],
            },
          ],
          relationships: [],
          namingConvention: { ...DEFAULT_NAMING_CONVENTION },
          versions: [],
          createdAt: now,
          updatedAt: now,
        };
        await onCreate(project);
        return;
      }

      if (tab === 'template') {
        const tpl = SCHEMA_TEMPLATES.find((t) => t.id === selectedTemplateId) || SCHEMA_TEMPLATES[0];
        const project: SchemaProject = {
          id: generateId('proj'),
          ownerId,
          name: name.trim() || tpl.name,
          description: description.trim() || tpl.description,
          folderId: folderId || null,
          isFavorite: false,
          dialect,
          tables: structuredClone(tpl.tables),
          relationships: structuredClone(tpl.relationships),
          namingConvention: { ...DEFAULT_NAMING_CONVENTION },
          versions: [
            {
              id: generateId('ver'),
              label: 'v1.0.0 Template Baseline',
              note: `Created from ${tpl.name} template`,
              createdAt: now,
              tables: structuredClone(tpl.tables),
              relationships: structuredClone(tpl.relationships),
            },
          ],
          createdAt: now,
          updatedAt: now,
        };
        await onCreate(project);
        return;
      }

      if (tab === 'sql') {
        if (!sqlInput.trim()) throw new Error('Paste or upload a SQL DDL file.');
        const parsed = parseSqlDDL(sqlInput);
        if (parsed.tables.length === 0) {
          throw new Error('No CREATE TABLE statements could be parsed from the provided SQL.');
        }
        if (parsed.warnings.length > 0) setWarnings(parsed.warnings);
        const project: SchemaProject = {
          id: generateId('proj'),
          ownerId,
          name: name.trim() || 'Imported SQL Schema',
          description: description.trim() || `Parsed from SQL DDL (${parsed.tables.length} tables).`,
          folderId: folderId || null,
          isFavorite: false,
          dialect,
          tables: parsed.tables,
          relationships: parsed.relationships,
          namingConvention: { ...DEFAULT_NAMING_CONVENTION },
          versions: [],
          createdAt: now,
          updatedAt: now,
        };
        await onCreate(project);
        return;
      }

      if (tab === 'json') {
        if (!jsonInput.trim()) throw new Error('Paste or upload a DataArchitect JSON file.');
        const project = parseImportedProjectJson(jsonInput, ownerId);
        if (folderId) project.folderId = folderId;
        if (name.trim()) project.name = name.trim();
        await onCreate(project);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create project.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">New Database Project</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 pt-4">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg w-fit">
            {(
              [
                { id: 'blank', label: 'Blank Schema' },
                { id: 'template', label: 'From Template' },
                { id: 'sql', label: 'Import .SQL' },
                { id: 'json', label: 'Import .JSON' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setError(null);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  tab === item.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-900 dark:text-rose-200 text-xs">
              {error}
            </div>
          )}

          {warnings.length > 0 && (
            <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs space-y-1">
              {warnings.map((w, i) => (
                <p key={i}>{w}</p>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Project Name {tab === 'template' && <span className="text-slate-400">(optional override)</span>}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={tab === 'template' ? 'Defaults to template name' : 'e.g. Inventory Core DB'}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Dialect</label>
                <select
                  value={dialect}
                  onChange={(e) => setDialect(e.target.value as SqlDialect)}
                  className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="postgresql">PostgreSQL</option>
                  <option value="mysql">MySQL 8</option>
                  <option value="sqlite">SQLite</option>
                  <option value="sqlserver">SQL Server</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Folder</label>
                <select
                  value={folderId}
                  onChange={(e) => setFolderId(e.target.value)}
                  className="w-full px-2.5 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                >
                  <option value="">Unfiled</option>
                  {folders.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {tab !== 'json' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Description</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Brief architectural scope..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          )}

          {tab === 'template' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {SCHEMA_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => {
                    setSelectedTemplateId(tpl.id);
                    setDialect(tpl.dialect);
                  }}
                  className={`p-3.5 rounded-lg border text-left transition-colors cursor-pointer ${
                    selectedTemplateId === tpl.id
                      ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-sm font-semibold text-slate-900 dark:text-white">{tpl.name}</span>
                    <span className="text-xs font-mono text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {tpl.tables.length} tables
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">{tpl.description}</p>
                </button>
              ))}
            </div>
          )}

          {tab === 'sql' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <FileCode2 className="w-3.5 h-3.5 text-emerald-600" />
                  SQL DDL Script (CREATE TABLE, ALTER TABLE FK, CREATE INDEX)
                </span>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Upload .sql
                  <input
                    type="file"
                    accept=".sql,.txt"
                    onChange={(e) => handleFileUpload(e, 'sql')}
                    className="hidden"
                  />
                </label>
              </div>
              <textarea
                rows={8}
                value={sqlInput}
                onChange={(e) => setSqlInput(e.target.value)}
                className="w-full p-3 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-950 text-emerald-200"
              />
            </div>
          )}

          {tab === 'json' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <FileJson className="w-3.5 h-3.5 text-emerald-600" />
                  DataArchitect Project JSON
                </span>
                <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Upload .json
                  <input
                    type="file"
                    accept=".json"
                    onChange={(e) => handleFileUpload(e, 'json')}
                    className="hidden"
                  />
                </label>
              </div>
              <textarea
                rows={8}
                value={jsonInput}
                onChange={(e) => setJsonInput(e.target.value)}
                placeholder='{"name": "My Schema", "tables": [...], "relationships": [...]}'
                className="w-full p-3 text-xs font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-950 text-emerald-200"
              />
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" />
              {busy ? 'Creating...' : 'Create & Open in Studio'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
