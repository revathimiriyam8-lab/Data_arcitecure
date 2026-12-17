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
