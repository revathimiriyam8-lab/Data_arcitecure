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
