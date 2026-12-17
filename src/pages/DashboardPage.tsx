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

