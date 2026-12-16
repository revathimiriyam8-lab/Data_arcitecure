import { parseWorkspaceBackupJson, type WorkspaceBackupPayload } from './sqlParser';
import {
  clearUserWorkspaceData,
  getActivitiesByUser,
  getExportsByUser,
  getFoldersByOwner,
  getProjectsByOwner,
  logActivity,
  logExport,
  saveFolder,
  saveProject,
} from './storage';

export async function exportWorkspaceBackup(userId: string): Promise<string> {
  const [folders, projects, activities, exports] = await Promise.all([
    getFoldersByOwner(userId),
    getProjectsByOwner(userId),
    getActivitiesByUser(userId),
    getExportsByUser(userId),
  ]);

  const payload: WorkspaceBackupPayload = {
    format: 'dataarchitect-workspace-backup',
    version: 1,
    exportedAt: new Date().toISOString(),
    folders,
    projects,
    activities,
    exports,
  };

  return JSON.stringify(payload, null, 2);
}

export async function restoreWorkspaceBackup(
  userId: string,
  rawJson: string,
  mode: 'merge' | 'replace' = 'merge'
): Promise<{ projectsCount: number; foldersCount: number }> {
  const payload = parseWorkspaceBackupJson(rawJson, userId);

  if (mode === 'replace') {
    await clearUserWorkspaceData(userId);
  }

  for (const folder of payload.folders) {
    await saveFolder(folder);
  }

  for (const project of payload.projects) {
    await saveProject(project);
  }

  for (const act of payload.activities.slice(0, 15)) {
    await logActivity({
      userId,
      projectId: act.projectId,
      projectName: act.projectName,
      action: act.action,
      detail: act.detail,
    });
  }

  for (const exp of payload.exports.slice(0, 15)) {
    await logExport({
      userId,
      projectId: exp.projectId,
      projectName: exp.projectName,
      format: exp.format,
      dialect: exp.dialect,
      sizeBytes: exp.sizeBytes,
      contentPreview: exp.contentPreview,
      fullContent: exp.fullContent,
      fileName: exp.fileName,
    });
  }

  await logActivity({
    userId,
    projectId: 'workspace',
    projectName: 'Workspace Backup',
    action: mode === 'replace' ? 'Replaced workspace from backup' : 'Merged workspace backup',
    detail: `Restored ${payload.projects.length} schemas and ${payload.folders.length} folders`,
  });

  return {
    projectsCount: payload.projects.length,
    foldersCount: payload.folders.length,
  };
}
