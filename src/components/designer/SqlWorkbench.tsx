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
