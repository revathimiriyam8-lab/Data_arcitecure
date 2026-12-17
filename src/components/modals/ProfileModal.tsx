import React, { useRef, useState } from 'react';
import { AlertTriangle, Check, Clock, Download, RefreshCw, Trash2, Upload, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { exportWorkspaceBackup, restoreWorkspaceBackup } from '../../lib/backup';
import { triggerFileDownload } from '../../lib/download';
import { clearUserWorkspaceData } from '../../lib/storage';
import type { SqlDialect } from '../../types/schema';

interface ProfileModalProps {
  onClose: () => void;
  onDataCleared: () => void;
}

export function ProfileModal({ onClose, onDataCleared }: ProfileModalProps) {
  const { user, session, updateProfile, renewSession, logout } = useAuth();
  const [name, setName] = useState(user?.name || '');
  const [organization, setOrganization] = useState(user?.organization || '');
  const [role, setRole] = useState(user?.role || '');
  const [defaultDialect, setDefaultDialect] = useState<SqlDialect>(user?.defaultDialect || 'postgresql');
  const [newPassword, setNewPassword] = useState('');
  const [saved, setSaved] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [backupBusy, setBackupBusy] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  if (!user) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaved(false);
    setStatusMessage(null);
    try {
      await updateProfile({
        name,
        organization,
        role,
        defaultDialect,
        newPassword: newPassword.trim() ? newPassword : undefined,
      });
      setNewPassword('');
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update profile.');
    }
  };

  const handleBackupDownload = async () => {
    setError(null);
    setStatusMessage(null);
    setBackupBusy(true);
    try {
      const json = await exportWorkspaceBackup(user.id);
      const stamp = new Date().toISOString().slice(0, 10);
      triggerFileDownload(`dataarchitect-workspace-backup-${stamp}.json`, json);
      setStatusMessage('Full workspace backup JSON downloaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to generate workspace backup.');
    } finally {
      setBackupBusy(false);
    }
  };

  const handleRestoreUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setStatusMessage(null);
    setBackupBusy(true);

    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await restoreWorkspaceBackup(user.id, String(reader.result || ''), restoreMode);
        setStatusMessage(
          `Restored ${res.projectsCount} schemas and ${res.foldersCount} folders (${restoreMode} mode).`
        );
        onDataCleared();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to restore workspace backup.');
      } finally {
        setBackupBusy(false);
      }
    };
    reader.onerror = () => {
      setError('Unable to read the selected backup file.');
      setBackupBusy(false);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleClearWorkspace = async () => {
    await clearUserWorkspaceData(user.id);
    setConfirmClear(false);
    onDataCleared();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg overflow-hidden max-h-[92vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Profile &amp; Workspace Settings
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{user.email}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-6 space-y-4 overflow-y-auto">
          <div className="p-3 rounded-lg border border-amber-200 bg-amber-50 dark:border-amber-900/50 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <span>
              Local browser authentication (IndexedDB + LocalStorage) is for studio demonstration only and is not suitable for production security.
            </span>
          </div>

          {session && (
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                <Clock className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                <span>
                  Local session expires:{' '}
                  <strong className="font-mono text-slate-900 dark:text-white">
                    {new Date(session.expiresAt).toLocaleString()}
                  </strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  renewSession();
                  setStatusMessage('Extended local session for another 7 days.');
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-300 dark:border-slate-700 hover:bg-white dark:hover:bg-slate-900 font-medium cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Renew
              </button>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-900 dark:text-rose-200 text-xs">
              {error}
            </div>
          )}

          {(saved || statusMessage) && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-900 dark:text-emerald-200 text-xs flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{statusMessage || 'Profile settings updated locally.'}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Role</label>
              <input
                type="text"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">Organization</label>
              <input
                type="text"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Default SQL Dialect
              </label>
              <select
                value={defaultDialect}
                onChange={(e) => setDefaultDialect(e.target.value as SqlDialect)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="postgresql">PostgreSQL</option>
                <option value="mysql">MySQL 8</option>
                <option value="sqlite">SQLite</option>
                <option value="sqlserver">SQL Server</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              New Local Password (leave blank to keep current)
            </label>
            <input
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
            />
          </div>

          {/* Workspace Backup & Restore */}
          <div className="p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-slate-900 dark:text-white">
                Workspace Backup &amp; Restore
              </span>
              <select
                aria-label="Restore mode"
                value={restoreMode}
                onChange={(e) => setRestoreMode(e.target.value as 'merge' | 'replace')}
                className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px]"
              >
                <option value="merge">Restore: Merge with existing</option>
                <option value="replace">Restore: Replace workspace</option>
              </select>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Export all schemas, version histories, folders, activity logs, and export history as a portable JSON archive.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={backupBusy}
                onClick={handleBackupDownload}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-900 dark:bg-slate-800 text-white font-medium hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-emerald-400" />
                Backup Workspace (.JSON)
              </button>

              <input
                ref={restoreInputRef}
                type="file"
                accept=".json"
                onChange={handleRestoreUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={backupBusy}
                onClick={() => restoreInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-medium hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-emerald-600" />
                Restore Backup (.JSON)
              </button>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            {!confirmClear ? (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 hover:text-rose-700 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear My Local Projects
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClearWorkspace}
                  className="px-2.5 py-1 rounded bg-rose-600 text-white text-xs font-medium cursor-pointer"
                >
                  Confirm Wipe
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={logout}
                className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Sign Out
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
