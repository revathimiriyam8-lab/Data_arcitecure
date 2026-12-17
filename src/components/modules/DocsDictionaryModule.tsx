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
