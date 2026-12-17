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
