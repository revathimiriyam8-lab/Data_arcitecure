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

