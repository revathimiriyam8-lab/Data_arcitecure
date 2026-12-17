import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Code2,
  Database,
  Download,
  FileJson,
  GitCompare,
  GraduationCap,
  Layers,
  Menu,
  Moon,
  PanelBottom,
  Plus,
  Redo2,
  Save,
  Search,
  SlidersHorizontal,
  Sun,
  Type,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { triggerFileDownload } from '../lib/download';
import { type NamingViolation } from '../lib/schemaAnalysis';
import { generateDDL, DEFAULT_SQL_OPTIONS, validateSchema } from '../lib/sqlEngine';
import { parseImportedProjectJson, parseSqlDDL } from '../lib/sqlParser';
import {
  generateId,
  getProjectById,
  getProjectsByOwner,
  logActivity,
  logExport,
  saveProject,
} from '../lib/storage';
import type {
  Cardinality,
  NamingConventionConfig,
  RelationshipDef,
  SchemaProject,
  SchemaSnapshot,
  SchemaVersion,
  SqlDialect,
  TableDef,
} from '../types/schema';
import { ERCanvas } from '../components/designer/ERCanvas';
import { PropertiesPanel } from '../components/designer/PropertiesPanel';
import { SqlWorkbench } from '../components/designer/SqlWorkbench';
import { VersionsCompareModule } from '../components/modules/VersionsCompareModule';
import { DocsDictionaryModule } from '../components/modules/DocsDictionaryModule';
import { NormalizationInspectorModule } from '../components/modules/NormalizationInspectorModule';
import { NamingSampleModule } from '../components/modules/NamingSampleModule';

interface StudioPageProps {
  projectId: string;
  onBackDashboard: () => void;
}

type StudioView = 'diagram' | 'sql' | 'versions' | 'docs' | 'normalization' | 'naming';

export function StudioPage({ projectId, onBackDashboard }: StudioPageProps) {
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [project, setProject] = useState<SchemaProject | null>(null);
  const [allProjects, setAllProjects] = useState<SchemaProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<StudioView>('diagram');
  const [showSqlDrawer, setShowSqlDrawer] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);
  const [selectedRelationshipId, setSelectedRelationshipId] = useState<string | null>(null);
  const [sidebarSearch, setSidebarSearch] = useState('');
  const [statusToast, setStatusToast] = useState<string | null>(null);

  // Undo / Redo stacks storing SchemaSnapshot
  const [past, setPast] = useState<SchemaSnapshot[]>([]);
  const [future, setFuture] = useState<SchemaSnapshot[]>([]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setStatusToast(msg);
    setTimeout(() => setStatusToast(null), 2800);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const loaded = await getProjectById(projectId);
        const ownerProjects = user ? await getProjectsByOwner(user.id) : [];
        if (active) {
          if (loaded && user && loaded.ownerId !== user.id) {
            setProject(null);
            setLoadError('This schema belongs to a different local workspace profile.');
          } else {
            setProject(loaded);
            setAllProjects(ownerProjects);
            setPast([]);
            setFuture([]);
            setSelectedTableId(loaded?.tables[0]?.id || null);
          }
          setLoading(false);
        }
      } catch (err) {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Unable to load schema project.');
          setLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [projectId, user]);

  // Persist project changes automatically
  const persistProject = useCallback(
    async (next: SchemaProject) => {
      setProject(next);
      try {
        await saveProject(next);
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to save changes locally.');
      }
    },
    [showToast]
  );

  const commitSchemaChange = useCallback(
    (
      updater: (
        tables: TableDef[],
        relationships: RelationshipDef[]
      ) => { tables: TableDef[]; relationships: RelationshipDef[] }
    ) => {
      if (!project) return;
      const snapshot: SchemaSnapshot = {
        tables: structuredClone(project.tables),
        relationships: structuredClone(project.relationships),
      };
      const nextState = updater(structuredClone(project.tables), structuredClone(project.relationships));
      setPast((prev) => [...prev.slice(-39), snapshot]);
      setFuture([]);
      persistProject({
        ...project,
        tables: nextState.tables,
        relationships: nextState.relationships,
      });
    },
    [project, persistProject]
  );

  const handleUndo = useCallback(() => {
    if (!project || past.length === 0) return;
    const prevSnap = past[past.length - 1];
    const currentSnap: SchemaSnapshot = {
      tables: structuredClone(project.tables),
      relationships: structuredClone(project.relationships),
    };
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [currentSnap, ...f]);
    persistProject({
      ...project,
      tables: prevSnap.tables,
      relationships: prevSnap.relationships,
    });
  }, [project, past, persistProject]);

  const handleRedo = useCallback(() => {
    if (!project || future.length === 0) return;
    const nextSnap = future[0];
    const currentSnap: SchemaSnapshot = {
      tables: structuredClone(project.tables),
      relationships: structuredClone(project.relationships),
    };
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, currentSnap]);
    persistProject({
      ...project,
      tables: nextSnap.tables,
      relationships: nextSnap.relationships,
    });
  }, [project, future, persistProject]);

  // Keyboard shortcuts for Undo / Redo
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (isInput) return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const validationIssues = useMemo(
    () => (project ? validateSchema(project.tables, project.relationships, project.dialect) : []),
    [project]
  );

  const drawerSqlPreview = useMemo(() => {
    if (!project || !showSqlDrawer) return '';
    return generateDDL(project.tables, project.relationships, {
      ...DEFAULT_SQL_OPTIONS,
      dialect: project.dialect,
    });
  }, [project, showSqlDrawer]);

  const handleAddTable = () => {
    if (!project) return;
    const count = project.tables.length;
    const newId = generateId('tbl');
    const colId = generateId('col');
    const newTable: TableDef = {
      id: newId,
      name: `entity_${count + 1}`,
      accent: (['emerald', 'slate', 'sky', 'amber'] as const)[count % 4],
      position: { x: 80 + (count % 3) * 340, y: 80 + Math.floor(count / 3) * 280 },
      columns: [
        {
          id: colId,
          name: 'id',
          dataType: project.dialect === 'sqlite' ? 'INT' : 'UUID',
          isPrimaryKey: true,
          isForeignKey: false,
          isUnique: true,
          isNullable: false,
        },
      ],
      indexes: [],
    };
    commitSchemaChange((tables, rels) => ({
      tables: [...tables, newTable],
      relationships: rels,
    }));
    setSelectedRelationshipId(null);
    setSelectedTableId(newId);
  };

  const handleUpdateTable = (updated: TableDef) => {
    commitSchemaChange((tables, rels) => ({
      tables: tables.map((t) => (t.id === updated.id ? updated : t)),
      relationships: rels,
    }));
  };

  const handleUpdateTablePosition = (tableId: string, pos: { x: number; y: number }) => {
    if (!project) return;
    const current = project.tables.find((t) => t.id === tableId);
    if (!current || (current.position.x === pos.x && current.position.y === pos.y)) return;
    commitSchemaChange((tables, rels) => ({
      tables: tables.map((t) => (t.id === tableId ? { ...t, position: pos } : t)),
      relationships: rels,
    }));
  };

  const handleAutoAlignTables = () => {
    commitSchemaChange((tables, rels) => ({
      tables: tables.map((t, idx) => ({
        ...t,
        position: {
          x: 60 + (idx % 3) * 340,
          y: 60 + Math.floor(idx / 3) * 320,
        },
      })),
      relationships: rels,
    }));
    showToast('Aligned tables to grid');
  };

  const handleDeleteTable = (tableId: string) => {
    commitSchemaChange((tables, rels) => ({
      tables: tables.filter((t) => t.id !== tableId),
      relationships: rels.filter((r) => r.sourceTableId !== tableId && r.targetTableId !== tableId),
    }));
    if (selectedTableId === tableId) setSelectedTableId(null);
  };

  const handleDuplicateTable = (tableId: string) => {
    if (!project) return;
    const orig = project.tables.find((t) => t.id === tableId);
    if (!orig) return;
    const copyId = generateId('tbl');
    const copy: TableDef = {
      ...structuredClone(orig),
      id: copyId,
      name: `${orig.name}_copy`,
      position: { x: orig.position.x + 40, y: orig.position.y + 40 },
      columns: orig.columns.map((c) => ({ ...c, id: generateId('col') })),
      indexes: [],
    };
    commitSchemaChange((tables, rels) => ({
      tables: [...tables, copy],
      relationships: rels,
    }));
    setSelectedTableId(copyId);
  };

  const handleConnectTables = (
    sourceTableId: string,
    targetTableId: string,
    cardinality: Cardinality = '1:N'
  ) => {
    if (!project) return;
    const srcTable = project.tables.find((t) => t.id === sourceTableId);
    const tgtTable = project.tables.find((t) => t.id === targetTableId);
    if (!srcTable || !tgtTable || srcTable.id === tgtTable.id) return;

    const srcPk = srcTable.columns.find((c) => c.isPrimaryKey) || srcTable.columns[0];
    if (!srcPk) {
      showToast(`Add a column to ${srcTable.name} before connecting a relationship.`);
      return;
    }

    const fkName = `${srcTable.name.replace(/s$/, '')}_id`;
    const fkCol = tgtTable.columns.find((c) => c.name.toLowerCase() === fkName.toLowerCase());
    const createdFkId = generateId('col');

    commitSchemaChange((tables, rels) => {
      const nextTables = tables.map((t) => {
        if (t.id !== tgtTable.id) return t;
        if (fkCol) {
          return {
            ...t,
            columns: t.columns.map((c) =>
              c.id === fkCol.id
                ? { ...c, isForeignKey: true, isUnique: cardinality === '1:1' ? true : c.isUnique }
                : c
            ),
          };
        }
        return {
          ...t,
          columns: [
            ...t.columns,
            {
              id: createdFkId,
              name: fkName,
              dataType: srcPk.dataType,
              length: srcPk.length,
              isPrimaryKey: false,
              isForeignKey: true,
              isUnique: cardinality === '1:1',
              isNullable: false,
            },
          ],
        };
      });

      const newRel: RelationshipDef = {
        id: generateId('rel'),
        name: `fk_${tgtTable.name}_${srcTable.name}`,
        sourceTableId: srcTable.id,
        sourceColumnId: srcPk.id,
        targetTableId: tgtTable.id,
        targetColumnId: fkCol ? fkCol.id : createdFkId,
        cardinality,
        onDelete: 'RESTRICT',
        onUpdate: 'CASCADE',
      };

      return { tables: nextTables, relationships: [...rels, newRel] };
    });

    showToast(`Linked ${srcTable.name} → ${tgtTable.name} (${cardinality})`);
  };

  const handleUpdateRelationship = (rel: RelationshipDef) => {
    commitSchemaChange((tables, rels) => ({
      tables,
      relationships: rels.map((r) => (r.id === rel.id ? rel : r)),
    }));
  };

  const handleDeleteRelationship = (relId: string) => {
    commitSchemaChange((tables, rels) => ({
      tables,
      relationships: rels.filter((r) => r.id !== relId),
    }));
    if (selectedRelationshipId === relId) setSelectedRelationshipId(null);
  };

  const handleMaterializeManyToMany = (relId: string) => {
    if (!project) return;
    const rel = project.relationships.find((r) => r.id === relId);
    if (!rel) return;
    const src = project.tables.find((t) => t.id === rel.sourceTableId);
    const tgt = project.tables.find((t) => t.id === rel.targetTableId);
    if (!src || !tgt) return;

    const srcPk = src.columns.find((c) => c.id === rel.sourceColumnId) || src.columns[0];
    const tgtPk = tgt.columns.find((c) => c.isPrimaryKey) || tgt.columns[0];
    if (!srcPk || !tgtPk) return;

    const jId = generateId('tbl');
    const jSrcColId = generateId('col');
    const jTgtColId = generateId('col');

    const junctionTable: TableDef = {
      id: jId,
      name: `${src.name}_${tgt.name}`,
      comment: `Associative junction table resolving M:N between ${src.name} and ${tgt.name}`,
      accent: 'emerald',
      position: {
        x: Math.round((src.position.x + tgt.position.x) / 2),
        y: Math.round((src.position.y + tgt.position.y) / 2) + 120,
      },
      columns: [
        {
          id: jSrcColId,
          name: `${src.name.replace(/s$/, '')}_id`,
          dataType: srcPk.dataType,
          length: srcPk.length,
          isPrimaryKey: true,
          isForeignKey: true,
          isUnique: false,
          isNullable: false,
        },
        {
          id: jTgtColId,
          name: `${tgt.name.replace(/s$/, '')}_id`,
          dataType: tgtPk.dataType,
          length: tgtPk.length,
          isPrimaryKey: true,
          isForeignKey: true,
          isUnique: false,
          isNullable: false,
        },
      ],
      indexes: [],
    };

    commitSchemaChange((tables, rels) => ({
      tables: [...tables, junctionTable],
      relationships: [
        ...rels.filter((r) => r.id !== relId),
        {
          id: generateId('rel'),
          name: `fk_${junctionTable.name}_${src.name}`,
          sourceTableId: src.id,
          sourceColumnId: srcPk.id,
          targetTableId: jId,
          targetColumnId: jSrcColId,
          cardinality: '1:N',
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
        {
          id: generateId('rel'),
          name: `fk_${junctionTable.name}_${tgt.name}`,
          sourceTableId: tgt.id,
          sourceColumnId: tgtPk.id,
          targetTableId: jId,
          targetColumnId: jTgtColId,
          cardinality: '1:N',
          onDelete: 'CASCADE',
          onUpdate: 'CASCADE',
        },
      ],
    }));
    setSelectedRelationshipId(null);
    setSelectedTableId(jId);
    showToast(`Materialized junction table ${junctionTable.name}`);
  };

  const handleSaveVersion = async (label: string, note: string) => {
    if (!project || !user) return;
    const version: SchemaVersion = {
      id: generateId('ver'),
      label,
      note,
      createdAt: new Date().toISOString(),
      tables: structuredClone(project.tables),
      relationships: structuredClone(project.relationships),
    };
    const next = { ...project, versions: [version, ...project.versions] };
    await persistProject(next);
    await logActivity({
      userId: user.id,
      projectId: project.id,
      projectName: project.name,
      action: 'Saved version snapshot',
      detail: `${label} (${project.tables.length} tables)`,
    });
    showToast(`Saved version ${label}`);
  };

  const handleRestoreVersion = (version: SchemaVersion) => {
    commitSchemaChange(() => ({
      tables: structuredClone(version.tables),
      relationships: structuredClone(version.relationships),
    }));
    showToast(`Restored ${version.label}`);
  };

  const handleApplyNamingFix = (violations: NamingViolation[]) => {
    commitSchemaChange((tables, rels) => {
      let nextTables = tables;
      for (const v of violations) {
        if (v.targetType === 'table') {
          nextTables = nextTables.map((t) => (t.id === v.tableId ? { ...t, name: v.suggestedName } : t));
        } else if (v.targetType === 'column' && v.columnId) {
          nextTables = nextTables.map((t) =>
            t.id === v.tableId
              ? {
                  ...t,
                  columns: t.columns.map((c) =>
                    c.id === v.columnId ? { ...c, name: v.suggestedName } : c
                  ),
                }
              : t
          );
        } else if (v.targetType === 'index' && v.indexId) {
          nextTables = nextTables.map((t) =>
            t.id === v.tableId
              ? {
                  ...t,
                  indexes: t.indexes.map((i) =>
                    i.id === v.indexId ? { ...i, name: v.suggestedName } : i
                  ),
                }
              : t
          );
        }
      }
      return { tables: nextTables, relationships: rels };
    });
    showToast(`Applied ${violations.length} naming fix${violations.length === 1 ? '' : 'es'}`);
  };

  const handleRecordExport = async (
    fileName: string,
    content: string,
    format: 'SQL' | 'JSON' | 'Markdown' | 'CSV' | 'HTML',
    dialectOverride?: SqlDialect
  ) => {
    triggerFileDownload(fileName, content);
    if (project && user) {
      await logExport({
        userId: user.id,
        projectId: project.id,
        projectName: project.name,
        format,
        dialect: format === 'SQL' ? dialectOverride || project.dialect : 'N/A',
        sizeBytes: new Blob([content]).size,
        contentPreview: content.slice(0, 180),
        fullContent: content,
        fileName,
      });
      await logActivity({
        userId: user.id,
        projectId: project.id,
        projectName: project.name,
        action: `Exported ${format}`,
        detail: fileName,
      });
    }
    showToast(`Downloaded ${fileName}`);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !project || !user) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      try {
        if (file.name.toLowerCase().endsWith('.json')) {
          const imported = parseImportedProjectJson(content, user.id);
          commitSchemaChange(() => ({
            tables: imported.tables,
            relationships: imported.relationships,
          }));
          showToast(`Imported ${imported.tables.length} tables from JSON`);
        } else {
          const parsed = parseSqlDDL(content);
          if (parsed.tables.length === 0) {
            showToast('No CREATE TABLE statements found in SQL file.');
            return;
          }
          commitSchemaChange(() => ({
            tables: parsed.tables,
            relationships: parsed.relationships,
          }));
          showToast(`Parsed ${parsed.tables.length} tables from SQL`);
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed to parse imported file.');
      }
    };
    reader.onerror = () => {
      showToast(`Unable to read "${file.name}".`);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-950 text-slate-300 text-sm">
        Loading studio workspace...
      </div>
    );
  }

  if (!project) {
    return (
      <div className="h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 p-6 text-center">
        <p className="text-base font-semibold mb-1">{loadError || 'Schema project not found'}</p>
        <p className="text-xs text-slate-500 mb-4">
          Verify the project exists in your current browser workspace.
        </p>
        <button
          type="button"
          onClick={onBackDashboard}
          className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-medium cursor-pointer"
        >
          Return to Dashboard
        </button>
      </div>
    );
  }

  const filteredTables = project.tables.filter((t) =>
    t.name.toLowerCase().includes(sidebarSearch.trim().toLowerCase())
  );
  const errorCount = validationIssues.filter((i) => i.severity === 'error').length;

  return (
    <div className="h-screen flex flex-col bg-slate-100 text-slate-900 dark:bg-slate-950 dark:text-slate-100 overflow-hidden">
      {/* Top IDE Toolbar */}
      <header className="min-h-13 shrink-0 px-3 py-1.5 border-b border-slate-800 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-label="Open studio navigation"
            className="lg:hidden p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <Menu className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onBackDashboard}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs text-slate-300 hover:text-white hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Projects</span>
          </button>

          <span className="text-slate-700 hidden sm:inline">/</span>

          <input
            type="text"
            aria-label="Project title"
            value={project.name}
            onChange={(e) => persistProject({ ...project, name: e.target.value })}
            onBlur={() => {
              if (!project.name.trim()) persistProject({ ...project, name: 'Untitled Schema' });
            }}
            className="bg-transparent text-sm font-semibold text-white border-b border-transparent hover:border-slate-700 focus:border-emerald-500 focus:outline-none px-1 py-0.5 truncate max-w-36 sm:max-w-56"
          />

          <select
            aria-label="Target SQL Dialect"
            value={project.dialect}
            onChange={(e) => persistProject({ ...project, dialect: e.target.value as SqlDialect })}
            className="px-2 py-1 rounded bg-slate-800 border border-slate-700 text-xs font-mono text-emerald-300"
          >
            <option value="postgresql">PostgreSQL</option>
            <option value="mysql">MySQL 8</option>
            <option value="sqlite">SQLite</option>
            <option value="sqlserver">SQL Server</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {statusToast && (
            <span className="hidden xl:inline-block px-2.5 py-1 rounded bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs mr-1">
              {statusToast}
            </span>
          )}

          <button
            type="button"
            onClick={handleUndo}
            disabled={past.length === 0}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={future.length === 0}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
            className="p-1.5 rounded text-slate-300 hover:text-white hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <span className="w-px h-5 bg-slate-800 mx-0.5 hidden sm:inline-block" />

          <button
            type="button"
            onClick={() =>
              handleSaveVersion(
                `v1.${project.versions.length}.0`,
                `Quick snapshot (${project.tables.length} tables)`
              )
            }
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 whitespace-nowrap cursor-pointer"
          >
            <Save className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden sm:inline">Snapshot</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".sql,.json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Import</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'schema';
              handleRecordExport(`${slug}.json`, JSON.stringify(project, null, 2), 'JSON');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 whitespace-nowrap cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5 text-emerald-400" />
            <span className="hidden md:inline">Export JSON</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'schema';
              const ddl = generateDDL(project.tables, project.relationships, {
                ...DEFAULT_SQL_OPTIONS,
                dialect: project.dialect,
              });
              handleRecordExport(`${slug}.${project.dialect}.sql`, ddl, 'SQL', project.dialect);
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Export SQL</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('sql')}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-mono whitespace-nowrap cursor-pointer ${
              errorCount > 0
                ? 'bg-rose-950/70 text-rose-300 border border-rose-800'
                : 'bg-slate-800 text-emerald-300'
            }`}
          >
            {errorCount > 0 ? <AlertCircle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
            <span className="tabular-nums">{validationIssues.length}</span>
          </button>

          {activeView === 'diagram' && (
            <button
              type="button"
              onClick={() => setMobileInspectorOpen(true)}
              aria-label="Open properties inspector"
              className="lg:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Inspector</span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Toggle theme"
            className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>
      </header>

      {/* Mobile toast bar when screen < xl */}
      {statusToast && (
        <div className="xl:hidden px-4 py-1.5 bg-emerald-950 text-emerald-200 text-xs border-b border-emerald-800 flex items-center justify-between">
          <span>{statusToast}</span>
          <button type="button" onClick={() => setStatusToast(null)} className="text-emerald-400 cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* IDE Body */}
      <div className="flex-1 flex min-h-0 relative">
        {/* Mobile Sidebar Backdrop */}
        {mobileNavOpen && (
          <div
            onClick={() => setMobileNavOpen(false)}
            className="fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-xs lg:hidden"
          />
        )}

        {/* Left Project Sidebar */}
        <aside
          className={`fixed inset-y-0 left-0 z-40 w-64 lg:w-60 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col min-h-0 transition-transform duration-200 lg:static lg:translate-x-0 ${
            mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="lg:hidden px-3 py-2.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900 dark:text-white">Studio Modules &amp; Entities</span>
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              aria-label="Close navigation"
              className="p-1 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Studio View Navigation */}
          <div className="p-2.5 border-b border-slate-200 dark:border-slate-800 space-y-0.5">
            {(
              [
                { id: 'diagram', label: 'ER Diagram Canvas', icon: Layers },
                { id: 'sql', label: 'SQL Engine', icon: Code2 },
                { id: 'versions', label: 'Versions & Diff', icon: GitCompare },
                { id: 'docs', label: 'Dictionary & Docs', icon: BookOpen },
                { id: 'normalization', label: 'Normalization & Edges', icon: GraduationCap },
                { id: 'naming', label: 'Naming & Sample Data', icon: Type },
              ] as const
            ).map((nav) => {
              const Icon = nav.icon;
              const active = activeView === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => {
                    setActiveView(nav.id);
                    setMobileNavOpen(false);
                  }}
                  className={`w-full px-2.5 py-1.5 rounded-md text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-600 text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{nav.label}</span>
                </button>
              );
            })}
          </div>

          {/* Entities Browser */}
          <div className="flex-1 flex flex-col min-h-0 p-2.5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Entities ({project.tables.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  setActiveView('diagram');
                  handleAddTable();
                  setMobileNavOpen(false);
                }}
                aria-label="Add table"
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-emerald-600 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="relative mb-2">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                placeholder="Filter tables..."
                className="w-full pl-8 pr-2 py-1 text-xs rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
            </div>

            <div className="flex-1 overflow-y-auto space-y-0.5">
              {filteredTables.map((t) => {
                const isSel = selectedTableId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setSelectedRelationshipId(null);
                      setSelectedTableId(t.id);
                      setActiveView('diagram');
                      setMobileNavOpen(false);
                    }}
                    className={`w-full px-2.5 py-1.5 rounded text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSel
                        ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 font-semibold'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0 font-mono truncate">
                      <Database className="w-3 h-3 shrink-0 opacity-70" />
                      {t.name}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400 tabular-nums shrink-0">
                      {t.columns.length}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {activeView === 'diagram' && (
            <div className="p-2.5 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setShowSqlDrawer((v) => !v);
                  setMobileNavOpen(false);
                }}
                className={`w-full px-3 py-1.5 rounded-md border text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                  showSqlDrawer
                    ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                <PanelBottom className="w-3.5 h-3.5" />
                {showSqlDrawer ? 'Hide SQL Drawer' : 'Show Live SQL Drawer'}
              </button>
            </div>
          )}
        </aside>

        {/* Main Active Workspace */}
        <main className="flex-1 flex min-w-0 min-h-0">
          {activeView === 'diagram' && (
            <>
              <div className="flex-1 flex flex-col min-w-0 min-h-0">
                <div className="flex-1 min-h-0">
                  <ERCanvas
                    tables={project.tables}
                    relationships={project.relationships}
                    selectedTableId={selectedTableId}
                    selectedRelationshipId={selectedRelationshipId}
                    onSelectTable={setSelectedTableId}
                    onSelectRelationship={setSelectedRelationshipId}
                    onUpdateTablePosition={handleUpdateTablePosition}
                    onAutoAlignTables={handleAutoAlignTables}
                    onAddTable={handleAddTable}
                    onConnectTables={(s, t) => handleConnectTables(s, t, '1:N')}
                  />
                </div>

                {showSqlDrawer && (
                  <div className="h-56 shrink-0 border-t border-slate-300 dark:border-slate-800 bg-slate-950 flex flex-col">
                    <div className="px-4 py-1.5 border-b border-slate-800 bg-slate-900 flex items-center justify-between text-xs">
                      <span className="font-mono text-slate-300">
                        Live DDL Preview ({project.dialect.toUpperCase()})
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveView('sql')}
                        className="text-emerald-400 hover:underline cursor-pointer"
                      >
                        Open Full SQL Workbench
                      </button>
                    </div>
                    <pre className="flex-1 p-3 font-mono text-[11px] text-emerald-200 overflow-auto leading-relaxed">
                      {drawerSqlPreview}
                    </pre>
                  </div>
                )}
              </div>

              {/* Desktop inline PropertiesPanel + Mobile/Tablet Drawer */}
              {mobileInspectorOpen && (
                <div
                  onClick={() => setMobileInspectorOpen(false)}
                  className="fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-xs lg:hidden"
                />
              )}
              <div
                className={`${
                  mobileInspectorOpen
                    ? 'fixed inset-y-0 right-0 z-40 w-full max-w-sm shadow-xl lg:static lg:max-w-none lg:shadow-none'
                    : 'hidden lg:flex'
                } flex h-full shrink-0`}
              >
                <PropertiesPanel
                  tables={project.tables}
                  relationships={project.relationships}
                  selectedTableId={selectedTableId}
                  selectedRelationshipId={selectedRelationshipId}
                  validationIssues={validationIssues}
                  onUpdateTable={handleUpdateTable}
                  onDeleteTable={handleDeleteTable}
                  onDuplicateTable={handleDuplicateTable}
                  onCreateRelationship={handleConnectTables}
                  onUpdateRelationship={handleUpdateRelationship}
                  onDeleteRelationship={handleDeleteRelationship}
                  onMaterializeManyToMany={handleMaterializeManyToMany}
                  onSelectTable={(id) => {
                    setSelectedRelationshipId(null);
                    setSelectedTableId(id);
                  }}
                  onSelectRelationship={(id) => {
                    setSelectedTableId(null);
                    setSelectedRelationshipId(id);
                  }}
                  onAddTable={handleAddTable}
                  onCloseMobile={() => setMobileInspectorOpen(false)}
                />
              </div>
            </>
          )}

          {activeView === 'sql' && (
            <div className="flex-1 min-w-0 min-h-0">
              <SqlWorkbench
                projectName={project.name}
                dialect={project.dialect}
                tables={project.tables}
                relationships={project.relationships}
                onChangeDialect={(dialect) => persistProject({ ...project, dialect })}
                onApplyParsedSql={(tables, relationships) => {
                  commitSchemaChange(() => ({ tables, relationships }));
                  showToast('Synced edited SQL back to ER Canvas');
                }}
                onRecordExport={(fileName, content, dialect) =>
                  handleRecordExport(fileName, content, 'SQL', dialect)
                }
              />
            </div>
          )}

          {activeView === 'versions' && (
            <div className="flex-1 min-w-0 min-h-0">
              <VersionsCompareModule
                project={project}
                allProjects={allProjects}
                dialect={project.dialect}
                onSaveVersion={handleSaveVersion}
                onRestoreVersion={handleRestoreVersion}
                onExportMigration={(fileName, sql) => handleRecordExport(fileName, sql, 'SQL', project.dialect)}
              />
            </div>
          )}

          {activeView === 'docs' && (
            <div className="flex-1 min-w-0 min-h-0">
              <DocsDictionaryModule
                projectName={project.name}
                description={project.description}
                dialect={project.dialect}
                tables={project.tables}
                relationships={project.relationships}
                onRecordExport={(fileName, content, format) =>
                  handleRecordExport(fileName, content, format)
                }
              />
            </div>
          )}

          {activeView === 'normalization' && (
            <div className="flex-1 min-w-0 min-h-0">
              <NormalizationInspectorModule
                tables={project.tables}
                relationships={project.relationships}
                onMaterializeManyToMany={handleMaterializeManyToMany}
                onSelectTable={(id) => {
                  setSelectedRelationshipId(null);
                  setSelectedTableId(id);
                  setActiveView('diagram');
                }}
                onSelectRelationship={(id) => {
                  setSelectedTableId(null);
                  setSelectedRelationshipId(id);
                  setActiveView('diagram');
                }}
              />
            </div>
          )}

          {activeView === 'naming' && (
            <div className="flex-1 min-w-0 min-h-0">
              <NamingSampleModule
                projectName={project.name}
                dialect={project.dialect}
                tables={project.tables}
                relationships={project.relationships}
                namingConfig={project.namingConvention}
                onUpdateNamingConfig={(cfg: NamingConventionConfig) =>
                  persistProject({ ...project, namingConvention: cfg })
                }
                onApplyNamingFix={handleApplyNamingFix}
                onRecordExport={(fileName, content, format) =>
                  handleRecordExport(fileName, content, format)
                }
              />
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
