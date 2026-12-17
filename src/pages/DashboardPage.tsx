import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowRight,
  Check,
  Copy,
  Database,
  Download,
  FileCode2,
  Folder,
  FolderPlus,
  HardDriveDownload,
  HardDriveUpload,
  History,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  Pencil,
  Plus,
  Search,
  Settings,
  Star,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { DEFAULT_NAMING_CONVENTION, SCHEMA_TEMPLATES } from '../data/templates';
import { exportWorkspaceBackup, restoreWorkspaceBackup } from '../lib/backup';
import { triggerFileDownload } from '../lib/download';
import {
  deleteFolder,
  deleteProject,
  generateId,
  getActivitiesByUser,
  getExportsByUser,
  getFoldersByOwner,
  getProjectsByOwner,
  logActivity,
  saveFolder,
  saveProject,
} from '../lib/storage';
import type {
  ActivityItem,
  ExportRecord,
  SchemaFolder,
  SchemaProject,
  SchemaTemplate,
} from '../types/schema';
import { NewProjectModal } from '../components/modals/NewProjectModal';
import { ProfileModal } from '../components/modals/ProfileModal';

interface DashboardPageProps {
  onOpenProject: (projectId: string) => void;
}

type NavSection = 'schemas' | 'favorites' | 'templates' | 'activity' | 'exports';

export function DashboardPage({ onOpenProject }: DashboardPageProps) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [projects, setProjects] = useState<SchemaProject[]>([]);
  const [folders, setFolders] = useState<SchemaFolder[]>([]);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [exports, setExports] = useState<ExportRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [activeNav, setActiveNav] = useState<NavSection>('schemas');
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [newFolderName, setNewFolderName] = useState('');
  const [showFolderInput, setShowFolderInput] = useState(false);

  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState('');
  const [confirmDeleteProjectId, setConfirmDeleteProjectId] = useState<string | null>(null);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showNewModal, setShowNewModal] = useState(false);
  const [newModalTab, setNewModalTab] = useState<'blank' | 'template' | 'sql' | 'json'>('blank');
  const [showProfileModal, setShowProfileModal] = useState(false);

  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const refreshAll = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [p, f, a, e] = await Promise.all([
        getProjectsByOwner(user.id),
        getFoldersByOwner(user.id),
        getActivitiesByUser(user.id),
        getExportsByUser(user.id),
      ]);
      setProjects(p);
      setFolders(f);
      setActivities(a);
      setExports(e);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to load workspace from local IndexedDB.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const showTemporaryStatus = (msg: string) => {
    setStatusBanner(msg);
    setTimeout(() => setStatusBanner(null), 3200);
  };

  const filteredProjects = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return projects.filter((p) => {
      if (activeNav === 'favorites' && !p.isFavorite) return false;
      if (activeNav === 'schemas' && selectedFolderId && p.folderId !== selectedFolderId) return false;
      if (!q) return true;
      const tableMatch = p.tables.some((t) => t.name.toLowerCase().includes(q));
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.dialect.toLowerCase().includes(q) ||
        tableMatch
      );
    });
  }, [projects, activeNav, selectedFolderId, searchQuery]);

  const handleCreateProject = async (project: SchemaProject) => {
    setErrorBanner(null);
    await saveProject(project);
    if (user) {
      await logActivity({
        userId: user.id,
        projectId: project.id,
        projectName: project.name,
        action: 'Created project',
        detail: `${project.tables.length} tables · ${project.dialect.toUpperCase()}`,
      });
    }
    setShowNewModal(false);
    await refreshAll();
    onOpenProject(project.id);
  };

  const handleUseTemplate = async (tpl: SchemaTemplate) => {
    if (!user) return;
    try {
      const now = new Date().toISOString();
      const project: SchemaProject = {
        id: generateId('proj'),
        ownerId: user.id,
        name: `${tpl.name}`,
        description: tpl.description,
        folderId: selectedFolderId || null,
        isFavorite: false,
        dialect: tpl.dialect,
        tables: structuredClone(tpl.tables),
        relationships: structuredClone(tpl.relationships),
        namingConvention: { ...DEFAULT_NAMING_CONVENTION },
        versions: [
          {
            id: generateId('ver'),
            label: 'v1.0.0 Template Initial',
            note: `Cloned from ${tpl.name}`,
            createdAt: now,
            tables: structuredClone(tpl.tables),
            relationships: structuredClone(tpl.relationships),
          },
        ],
        createdAt: now,
        updatedAt: now,
      };
      await handleCreateProject(project);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to clone template.');
    }
  };

  const handleToggleFavorite = async (project: SchemaProject) => {
    try {
      const updated = { ...project, isFavorite: !project.isFavorite };
      await saveProject(updated);
      setProjects((prev) => prev.map((p) => (p.id === project.id ? updated : p)));
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to update favorite status.');
    }
  };

  const handleMoveFolder = async (project: SchemaProject, nextFolderId: string) => {
    try {
      const updated = { ...project, folderId: nextFolderId || null };
      await saveProject(updated);
      setProjects((prev) => prev.map((p) => (p.id === project.id ? updated : p)));
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to move project to folder.');
    }
  };

  const handleDuplicateProject = async (project: SchemaProject) => {
    if (!user) return;
    try {
      const now = new Date().toISOString();
      const copy: SchemaProject = {
        ...structuredClone(project),
        id: generateId('proj'),
        name: `${project.name} (Copy)`,
        isFavorite: false,
        createdAt: now,
        updatedAt: now,
      };
      await saveProject(copy);
      await logActivity({
        userId: user.id,
        projectId: copy.id,
        projectName: copy.name,
        action: 'Duplicated project',
        detail: `Cloned from ${project.name}`,
      });
      await refreshAll();
      showTemporaryStatus(`Duplicated "${project.name}"`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to duplicate project.');
    }
  };

  const handleDeleteProject = async (project: SchemaProject) => {
    try {
      await deleteProject(project.id);
      if (user) {
        await logActivity({
          userId: user.id,
          projectId: project.id,
          projectName: project.name,
          action: 'Deleted project',
          detail: 'Removed from local IndexedDB storage',
        });
      }
      setConfirmDeleteProjectId(null);
      await refreshAll();
      showTemporaryStatus(`Deleted "${project.name}"`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to delete project.');
    }
  };

  const handleCreateFolder = async () => {
    if (!user || !newFolderName.trim()) return;
    try {
      const folder: SchemaFolder = {
        id: generateId('fld'),
        ownerId: user.id,
        name: newFolderName.trim(),
        createdAt: new Date().toISOString(),
      };
      await saveFolder(folder);
      setNewFolderName('');
      setShowFolderInput(false);
      await refreshAll();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to create folder.');
    }
  };

  const handleRenameFolder = async (folder: SchemaFolder) => {
    const clean = editingFolderName.trim();
    if (!clean) {
      setEditingFolderId(null);
      return;
    }
    try {
      await saveFolder({ ...folder, name: clean });
      setEditingFolderId(null);
      setEditingFolderName('');
      await refreshAll();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to rename folder.');
    }
  };

  const handleDeleteFolder = async (folderId: string) => {
    try {
      for (const p of projects.filter((x) => x.folderId === folderId)) {
        await saveProject({ ...p, folderId: null });
      }
      await deleteFolder(folderId);
      if (selectedFolderId === folderId) setSelectedFolderId(null);
      await refreshAll();
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to delete folder.');
    }
  };

  const handleBackupWorkspace = async () => {
    if (!user) return;
    setErrorBanner(null);
    try {
      const payload = await exportWorkspaceBackup(user.id);
      const stamp = new Date().toISOString().slice(0, 10);
      triggerFileDownload(`dataarchitect-workspace-backup-${stamp}.json`, payload);
      showTemporaryStatus('Downloaded full workspace backup archive.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to export workspace backup.');
    }
  };

  const handleRestoreBackupFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    setErrorBanner(null);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await restoreWorkspaceBackup(user.id, String(reader.result || ''), 'merge');
        await refreshAll();
        showTemporaryStatus(
          `Restored ${res.projectsCount} schemas and ${res.foldersCount} folders into your workspace.`
        );
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Unable to restore backup file.');
      }
    };
    reader.onerror = () => {
      setErrorBanner('Failed to read the backup file.');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  if (!user) return null;

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-xs lg:hidden"
        />
      )}

      {/* Left Workspace Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 w-64 shrink-0 border-r border-slate-200 dark:border-slate-800 bg-slate-900 text-slate-100 flex flex-col justify-between transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="overflow-y-auto flex-1">
          <div className="h-14 px-5 border-b border-slate-800 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="w-6 h-6 rounded bg-emerald-600 text-white flex items-center justify-center">
                <Database className="w-3.5 h-3.5" />
              </span>
              <span className="font-bold text-sm tracking-tight text-white">DataArchitect</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle color theme"
                className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="Close workspace navigation"
                className="lg:hidden p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-3 space-y-1">
            {(
              [
                { id: 'schemas', label: 'All Schemas', icon: LayoutGrid, count: projects.length },
                {
                  id: 'favorites',
                  label: 'Favorites',
                  icon: Star,
                  count: projects.filter((p) => p.isFavorite).length,
                },
                { id: 'templates', label: 'Templates', icon: FileCode2, count: SCHEMA_TEMPLATES.length },
                { id: 'activity', label: 'Recent Activity', icon: Activity, count: activities.length },
                { id: 'exports', label: 'Export History', icon: History, count: exports.length },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.id && !(item.id === 'schemas' && selectedFolderId);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveNav(item.id);
                    setSelectedFolderId(null);
                    setSidebarOpen(false);
                  }}
                  className={`w-full px-3 py-2 rounded-lg text-xs font-medium flex items-center justify-between transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-600/20 text-emerald-300'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-2.5 whitespace-nowrap">
                    <Icon className="w-4 h-4 shrink-0" />
                    {item.label}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400 tabular-nums">{item.count}</span>
                </button>
              );
            })}
          </div>

          {/* Schema Folders */}
          <div className="px-3 pt-4 pb-2">
            <div className="px-2 flex items-center justify-between mb-2">
              <span className="text-xs font-medium text-slate-400">Schema Folders</span>
              <button
                type="button"
                onClick={() => setShowFolderInput((v) => !v)}
                aria-label="New folder"
                className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
            </div>

            {showFolderInput && (
              <div className="px-1 mb-2 flex items-center gap-1">
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleCreateFolder()}
                  placeholder="Folder name..."
                  className="w-full px-2 py-1 text-xs rounded bg-slate-800 border border-slate-700 text-white focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  onClick={handleCreateFolder}
                  className="px-2 py-1 text-xs rounded bg-emerald-600 text-white cursor-pointer"
                >
                  Add
                </button>
              </div>
            )}

            <div className="space-y-0.5">
              {folders.map((folder) => {
                const count = projects.filter((p) => p.folderId === folder.id).length;
                const isSel = activeNav === 'schemas' && selectedFolderId === folder.id;
                const isEditing = editingFolderId === folder.id;

                if (isEditing) {
                  return (
                    <div key={folder.id} className="px-2 py-1 flex items-center gap-1">
                      <input
                        type="text"
                        value={editingFolderName}
                        onChange={(e) => setEditingFolderName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleRenameFolder(folder);
                          if (e.key === 'Escape') setEditingFolderId(null);
                        }}
                        autoFocus
                        className="w-full px-2 py-1 text-xs rounded bg-slate-800 border border-emerald-500 text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleRenameFolder(folder)}
                        aria-label="Save folder name"
                        className="p-1 text-emerald-400 hover:text-emerald-300 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingFolderId(null)}
                        aria-label="Cancel folder rename"
                        className="p-1 text-slate-400 hover:text-white cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                }

                return (
                  <div
                    key={folder.id}
                    className={`group flex items-center justify-between px-3 py-1.5 rounded-lg text-xs transition-colors ${
                      isSel ? 'bg-slate-800 text-emerald-300' : 'text-slate-300 hover:bg-slate-800/70'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveNav('schemas');
                        setSelectedFolderId(folder.id);
                        setSidebarOpen(false);
                      }}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <Folder className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="truncate">{folder.name}</span>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="font-mono text-[11px] text-slate-500 tabular-nums mr-0.5">{count}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingFolderId(folder.id);
                          setEditingFolderName(folder.name);
                        }}
                        aria-label={`Rename folder ${folder.name}`}
                        className="lg:opacity-0 lg:group-hover:opacity-100 text-slate-500 hover:text-emerald-400 p-0.5 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteFolder(folder.id)}
                        aria-label={`Delete folder ${folder.name}`}
                        className="lg:opacity-0 lg:group-hover:opacity-100 text-slate-500 hover:text-rose-400 p-0.5 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Workspace Backup & Restore Quick Actions */}
          <div className="px-3 pt-4 pb-3 border-t border-slate-800/80 mt-2 space-y-1.5">
            <p className="px-2 text-[11px] font-medium text-slate-400">Backup &amp; Restore</p>
            <button
              type="button"
              onClick={handleBackupWorkspace}
              className="w-full px-3 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-slate-800 hover:text-white flex items-center gap-2 cursor-pointer"
            >
              <HardDriveDownload className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Export Full Backup</span>
            </button>
            <input
              ref={restoreInputRef}
              type="file"
              accept=".json"
              onChange={handleRestoreBackupFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => restoreInputRef.current?.click()}
              className="w-full px-3 py-1.5 rounded-lg text-xs text-slate-300 hover:bg-slate-800 hover:text-white flex items-center gap-2 cursor-pointer"
            >
              <HardDriveUpload className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>Restore Backup (.JSON)</span>
            </button>
          </div>
        </div>

        {/* User Footer */}
        <div className="p-3 border-t border-slate-800 shrink-0">
          <div className="px-2 py-2 rounded-lg bg-slate-800/60 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{user.name}</p>
              <p className="text-[11px] text-slate-400 truncate">{user.organization}</p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowProfileModal(true)}
                aria-label="Profile settings"
                className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-700 cursor-pointer"
              >
                <Settings className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={logout}
                aria-label="Sign out"
                className="p-1.5 rounded text-slate-400 hover:text-rose-300 hover:bg-slate-700 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="min-h-14 py-2 px-4 sm:px-6 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-1 min-w-[200px] max-w-md">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open workspace navigation"
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="relative w-full">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search schemas, tables, or SQL dialects..."
                className="w-full pl-9 pr-3 py-1.5 text-sm rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setNewModalTab('sql');
                setShowNewModal(true);
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Import SQL / JSON
            </button>
            <button
              type="button"
              onClick={() => {
                setNewModalTab('blank');
                setShowNewModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Database Project
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 overflow-y-auto space-y-6">
          {errorBanner && (
            <div
              role="alert"
              className="p-3.5 rounded-lg border border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200 text-xs flex items-center justify-between gap-3"
            >
              <span className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {errorBanner}
              </span>
              <button type="button" onClick={() => setErrorBanner(null)} className="underline shrink-0 cursor-pointer">
                Dismiss
              </button>
            </div>
          )}

          {statusBanner && (
            <div
              role="status"
              className="p-3.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200 text-xs flex items-center justify-between gap-3"
            >
              <span className="flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                {statusBanner}
              </span>
              <button type="button" onClick={() => setStatusBanner(null)} className="underline shrink-0 cursor-pointer">
                Dismiss
              </button>
            </div>
          )}

          {(activeNav === 'schemas' || activeNav === 'favorites') && (
            <>
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                    {activeNav === 'favorites'
                      ? 'Favorite Schemas'
                      : selectedFolderId
                      ? folders.find((f) => f.id === selectedFolderId)?.name || 'Folder'
                      : 'Recent Schemas'}
                  </h1>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    <span className="tabular-nums">{filteredProjects.length}</span> projects stored locally in IndexedDB
                  </p>
                </div>
              </div>

              {loading ? (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {[1, 2, 3].map((k) => (
                    <div
                      key={k}
                      className="h-44 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 animate-pulse"
                    />
                  ))}
                </div>
              ) : filteredProjects.length === 0 ? (
                <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-10 text-center bg-white dark:bg-slate-900">
                  <p className="text-sm font-semibold text-slate-900 dark:text-white mb-1">
                    {searchQuery.trim()
                      ? `No schemas match "${searchQuery.trim()}"`
                      : activeNav === 'favorites'
                      ? 'No favorite schemas yet'
                      : 'No database schemas in this view'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
                    {searchQuery.trim()
                      ? 'Clear your search filter or create a new database schema.'
                      : 'Create a new schema project, import an existing .sql DDL file, or start from a template.'}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {searchQuery.trim() && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium cursor-pointer"
                      >
                        Clear Search
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setNewModalTab('blank');
                        setShowNewModal(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Create Schema Project
                    </button>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredProjects.map((project) => {
                    const folderName = folders.find((f) => f.id === project.folderId)?.name || 'Unfiled';
                    const confirmingDelete = confirmDeleteProjectId === project.id;

                    return (
                      <div
                        key={project.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between hover:border-emerald-400 dark:hover:border-emerald-600 transition-colors"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2 mb-2">
                            <button
                              type="button"
                              onClick={() => onOpenProject(project.id)}
                              className="text-left text-base font-semibold text-slate-900 dark:text-white hover:text-emerald-600 dark:hover:text-emerald-400 truncate cursor-pointer"
                            >
                              {project.name}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleFavorite(project)}
                              aria-label={project.isFavorite ? 'Unfavorite' : 'Favorite'}
                              className="p-1 text-slate-400 hover:text-amber-500 shrink-0 cursor-pointer"
                            >
                              <Star
                                className={`w-4 h-4 ${
                                  project.isFavorite ? 'fill-amber-400 text-amber-400' : ''
                                }`}
                              />
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 mb-3">
                            <span className="font-mono uppercase text-emerald-700 dark:text-emerald-400 font-medium">
                              {project.dialect}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{project.tables.length} tables</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{project.relationships.length} relations</span>
                            <span aria-hidden="true">·</span>
                            <span>{folderName}</span>
                          </div>

                          <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 mb-4">
                            {project.description}
                          </p>
                        </div>

                        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                          {confirmingDelete ? (
                            <div className="flex items-center gap-1.5 text-xs">
                              <button
                                type="button"
                                onClick={() => handleDeleteProject(project)}
                                className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-medium cursor-pointer"
                              >
                                Delete
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteProjectId(null)}
                                className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1">
                              <select
                                aria-label="Move to folder"
                                value={project.folderId || ''}
                                onChange={(e) => handleMoveFolder(project, e.target.value)}
                                className="text-[11px] px-2 py-1 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 max-w-28"
                              >
                                <option value="">Unfiled</option>
                                {folders.map((f) => (
                                  <option key={f.id} value={f.id}>
                                    {f.name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => handleDuplicateProject(project)}
                                aria-label="Duplicate project"
                                className="p-1.5 rounded text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteProjectId(project.id)}
                                aria-label="Delete project"
                                className="p-1.5 rounded text-slate-400 hover:text-rose-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={() => onOpenProject(project.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
                          >
                            Open Studio
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {activeNav === 'schemas' && !selectedFolderId && (
                <section className="pt-4 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-sm font-semibold text-slate-900 dark:text-white">Starter Templates</h2>
                    <button
                      type="button"
                      onClick={() => setActiveNav('templates')}
                      className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      View all templates
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
                    {SCHEMA_TEMPLATES.map((tpl) => (
                      <div
                        key={tpl.id}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between"
                      >
                        <div>
                          <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                            {tpl.category} · <span className="font-mono uppercase">{tpl.dialect}</span>
                          </p>
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-white mb-1">{tpl.name}</h3>
                          <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2 mb-3">
                            {tpl.description}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleUseTemplate(tpl)}
                          className="w-full py-1.5 rounded-md border border-emerald-600/30 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-medium hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors cursor-pointer"
                        >
                          Use Template
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}

          {activeNav === 'templates' && (
            <section>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white mb-1">Architecture Templates</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-6">
                Clone production-patterned schemas with primary keys, foreign-key cascades, and indexes pre-configured.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {SCHEMA_TEMPLATES.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                          {tpl.category} · {tpl.dialect.toUpperCase()}
                        </span>
                        <span className="font-mono text-xs text-slate-500 tabular-nums">
                          {tpl.tables.length} tables · {tpl.relationships.length} relations
                        </span>
                      </div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-2">{tpl.name}</h3>
                      <p className="text-xs text-slate-600 dark:text-slate-400 mb-4">{tpl.description}</p>
                      <div className="flex flex-wrap gap-1.5 text-[11px] font-mono text-slate-500 mb-4">
                        {tpl.tables
                          .map((t) => <span key={t.id}>{t.name}</span>)
                          .reduce(
                            (acc, el, i) => (i === 0 ? [el] : [...acc, <span key={`sep-${i}`}>·</span>, el]),
                            [] as React.ReactNode[]
                          )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleUseTemplate(tpl)}
                      className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer"
                    >
                      Clone Template into Studio
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {activeNav === 'activity' && (
            <section>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white mb-1">Recent Activity</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-6">
                Audit trail of local modeling changes, snapshots, and imports.
              </p>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                {activities.length === 0 ? (
                  <p className="p-8 text-center text-xs text-slate-500">No activity recorded yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          <th className="py-2.5 px-4 font-medium whitespace-nowrap">Action</th>
                          <th className="py-2.5 px-4 font-medium whitespace-nowrap">Project</th>
                          <th className="py-2.5 px-4 font-medium">Details</th>
                          <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Timestamp</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {activities.map((act) => (
                          <tr key={act.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-white whitespace-nowrap">{act.action}</td>
                            <td className="py-2.5 px-4 text-emerald-700 dark:text-emerald-400 whitespace-nowrap">{act.projectName}</td>
                            <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400">{act.detail}</td>
                            <td className="py-2.5 px-4 text-right font-mono text-slate-500 tabular-nums whitespace-nowrap">
                              {new Date(act.timestamp).toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          )}

          {activeNav === 'exports' && (
            <section>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white mb-1">Export History</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-6">
                Previously downloaded SQL DDL scripts, JSON backups, Markdown docs, and CSV data dictionaries.
              </p>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                {exports.length === 0 ? (
                  <p className="p-8 text-center text-xs text-slate-500">
                    No exports yet. Export SQL, JSON, Markdown, or CSV from inside the Studio.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                          <th className="py-2.5 px-4 font-medium whitespace-nowrap">File Name</th>
                          <th className="py-2.5 px-4 font-medium whitespace-nowrap">Project</th>
                          <th className="py-2.5 px-4 font-medium whitespace-nowrap">Format / Dialect</th>
                          <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Size</th>
                          <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Exported</th>
                          <th className="py-2.5 px-4 font-medium text-right whitespace-nowrap">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {exports.map((exp) => (
                          <tr key={exp.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="py-2.5 px-4 font-mono text-slate-900 dark:text-white whitespace-nowrap">{exp.fileName}</td>
                            <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300 whitespace-nowrap">{exp.projectName}</td>
                            <td className="py-2.5 px-4 font-mono text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                              {exp.format} · {exp.dialect}
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                              {(exp.sizeBytes / 1024).toFixed(1)} KB
                            </td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                              {new Date(exp.timestamp).toLocaleString()}
                            </td>
                            <td className="py-2.5 px-4 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => triggerFileDownload(exp.fileName, exp.fullContent)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                                Download
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          )}
        </main>
      </div>

      {showNewModal && (
        <NewProjectModal
          ownerId={user.id}
          defaultDialect={user.defaultDialect}
          folders={folders}
          initialTab={newModalTab}
          onClose={() => setShowNewModal(false)}
          onCreate={handleCreateProject}
        />
      )}

      {showProfileModal && (
        <ProfileModal
          onClose={() => setShowProfileModal(false)}
          onDataCleared={refreshAll}
        />
      )}
    </div>
  );
}
