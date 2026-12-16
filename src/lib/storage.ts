import type {
  ActivityItem,
  AuthSession,
  ExportRecord,
  LocalUser,
  SchemaFolder,
  SchemaProject,
  SqlDialect,
} from '../types/schema';
import { DEFAULT_NAMING_CONVENTION, SCHEMA_TEMPLATES } from '../data/templates';

const DB_NAME = 'dataarchitect_studio_db';
const DB_VERSION = 1;

const SESSION_KEY = 'da_local_session_v1';
const THEME_KEY = 'da_theme_mode_v1';

const STORES = {
  users: 'users',
  projects: 'projects',
  folders: 'folders',
  activities: 'activities',
  exports: 'exports',
} as const;

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function hashPassword(password: string, salt = 'da-local-salt'): Promise<string> {
  const input = new TextEncoder().encode(`${salt}:${password}`);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', input);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash << 5) - hash + input[i];
    hash |= 0;
  }
  return `fb-${Math.abs(hash).toString(16)}`;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORES.users)) {
        const userStore = db.createObjectStore(STORES.users, { keyPath: 'id' });
        userStore.createIndex('email', 'email', { unique: true });
      }
      if (!db.objectStoreNames.contains(STORES.projects)) {
        const projectStore = db.createObjectStore(STORES.projects, { keyPath: 'id' });
        projectStore.createIndex('ownerId', 'ownerId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.folders)) {
        const folderStore = db.createObjectStore(STORES.folders, { keyPath: 'id' });
        folderStore.createIndex('ownerId', 'ownerId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.activities)) {
        const actStore = db.createObjectStore(STORES.activities, { keyPath: 'id' });
        actStore.createIndex('userId', 'userId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.exports)) {
        const expStore = db.createObjectStore(STORES.exports, { keyPath: 'id' });
        expStore.createIndex('userId', 'userId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const lsRead = <T,>(key: string): T[] => {
  try {
    const raw = localStorage.getItem(`da_fallback_${key}`);
    return raw ? (JSON.parse(raw) as T[]) : [];
  } catch {
    return [];
  }
};

const lsWrite = <T,>(key: string, items: T[]): void => {
  try {
    localStorage.setItem(`da_fallback_${key}`, JSON.stringify(items));
  } catch {
    // ignore quota errors
  }
};

async function idbGetAll<T>(storeName: string): Promise<T[]> {
  try {
    const db = await openDB();
    return await new Promise<T[]>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as T[]) || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return lsRead<T>(storeName);
  }
}

async function idbPut<T extends { id: string }>(storeName: string, item: T): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const items = lsRead<T>(storeName);
    const idx = items.findIndex((x) => x.id === item.id);
    if (idx >= 0) items[idx] = item;
    else items.push(item);
    lsWrite(storeName, items);
  }
}

async function idbDelete(storeName: string, id: string): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const items = lsRead<{ id: string }>(storeName).filter((x) => x.id !== id);
    lsWrite(storeName, items);
  }
}

export const localSessionStorage = {
  inspectSession(): { session: AuthSession | null; expired: boolean } {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return { session: null, expired: false };
      const parsed = JSON.parse(raw) as AuthSession;
      if (!parsed.expiresAt || new Date(parsed.expiresAt).getTime() <= Date.now()) {
        localStorage.removeItem(SESSION_KEY);
        return { session: null, expired: true };
      }
      return { session: parsed, expired: false };
    } catch {
      localStorage.removeItem(SESSION_KEY);
      return { session: null, expired: false };
    }
  },
  getSession(): AuthSession | null {
    return this.inspectSession().session;
  },
  setSession(userId: string, ttlMs = 7 * 24 * 60 * 60 * 1000): AuthSession {
    const session: AuthSession = {
      token: generateId('sess'),
      userId,
      expiresAt: new Date(Date.now() + ttlMs).toISOString(),
    };
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    return session;
  },
  clearSession(): void {
    localStorage.removeItem(SESSION_KEY);
  },
  getTheme(): 'light' | 'dark' {
    try {
      const v = localStorage.getItem(THEME_KEY);
      return v === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  },
  setTheme(theme: 'light' | 'dark'): void {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  },
};

export async function getAllUsers(): Promise<LocalUser[]> {
  return idbGetAll<LocalUser>(STORES.users);
}

export async function getUserById(id: string): Promise<LocalUser | null> {
  const users = await getAllUsers();
  return users.find((u) => u.id === id) || null;
}

export async function getUserByEmail(email: string): Promise<LocalUser | null> {
  const normalized = email.trim().toLowerCase();
  const users = await getAllUsers();
  return users.find((u) => u.email.toLowerCase() === normalized) || null;
}

export async function saveUser(user: LocalUser): Promise<void> {
  await idbPut(STORES.users, user);
}

export async function seedStarterWorkspaceForUser(userId: string, preferredDialect: SqlDialect = 'postgresql'): Promise<void> {
  const existing = await getProjectsByOwner(userId);
  if (existing.length > 0) return;

  const now = new Date().toISOString();
  const folderCore: SchemaFolder = {
    id: generateId('fld'),
    ownerId: userId,
    name: 'Core Platform',
    createdAt: now,
  };
  const folderFinance: SchemaFolder = {
    id: generateId('fld'),
    ownerId: userId,
    name: 'Billing & Ledger',
    createdAt: now,
  };
  await idbPut(STORES.folders, folderCore);
  await idbPut(STORES.folders, folderFinance);

  const tplEcom = SCHEMA_TEMPLATES[0];
  const tplBilling = SCHEMA_TEMPLATES[1];

  const p1: SchemaProject = {
    id: generateId('proj'),
    ownerId: userId,
    name: 'Commerce Platform Schema',
    description: tplEcom.description,
    folderId: folderCore.id,
    isFavorite: true,
    dialect: preferredDialect,
    tables: structuredClone(tplEcom.tables),
    relationships: structuredClone(tplEcom.relationships),
    namingConvention: { ...DEFAULT_NAMING_CONVENTION },
    versions: [
      {
        id: generateId('ver'),
        label: 'v1.0.0 Initial Architecture',
        note: 'Starter schema with customers, orders, products, order_items, and payments.',
        createdAt: now,
        tables: structuredClone(tplEcom.tables),
        relationships: structuredClone(tplEcom.relationships),
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  const p2: SchemaProject = {
    id: generateId('proj'),
    ownerId: userId,
    name: 'SaaS Subscription Engine',
    description: tplBilling.description,
    folderId: folderFinance.id,
    isFavorite: false,
    dialect: preferredDialect,
    tables: structuredClone(tplBilling.tables),
    relationships: structuredClone(tplBilling.relationships),
    namingConvention: { ...DEFAULT_NAMING_CONVENTION },
    versions: [
      {
        id: generateId('ver'),
        label: 'v1.0.0 Baseline',
        note: 'Initial multi-tenant subscription and invoice schema.',
        createdAt: now,
        tables: structuredClone(tplBilling.tables),
        relationships: structuredClone(tplBilling.relationships),
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  await idbPut(STORES.projects, p1);
  await idbPut(STORES.projects, p2);

  await logActivity({
    userId,
    projectId: p1.id,
    projectName: p1.name,
    action: 'Created project',
    detail: 'Initialized Commerce Platform Schema from template',
  });
}

export async function getProjectsByOwner(ownerId: string): Promise<SchemaProject[]> {
  const all = await idbGetAll<SchemaProject>(STORES.projects);
  return all
    .filter((p) => p.ownerId === ownerId)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export async function getProjectById(projectId: string): Promise<SchemaProject | null> {
  const all = await idbGetAll<SchemaProject>(STORES.projects);
  return all.find((p) => p.id === projectId) || null;
}

export async function saveProject(project: SchemaProject): Promise<void> {
  await idbPut(STORES.projects, {
    ...project,
    updatedAt: new Date().toISOString(),
  });
}

export async function deleteProject(projectId: string): Promise<void> {
  await idbDelete(STORES.projects, projectId);
}

export async function getFoldersByOwner(ownerId: string): Promise<SchemaFolder[]> {
  const all = await idbGetAll<SchemaFolder>(STORES.folders);
  return all
    .filter((f) => f.ownerId === ownerId)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function saveFolder(folder: SchemaFolder): Promise<void> {
  await idbPut(STORES.folders, folder);
}

export async function deleteFolder(folderId: string): Promise<void> {
  await idbDelete(STORES.folders, folderId);
}

export async function getActivitiesByUser(userId: string): Promise<ActivityItem[]> {
  const all = await idbGetAll<ActivityItem>(STORES.activities);
  return all
    .filter((a) => a.userId === userId)
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 40);
}

export async function logActivity(entry: Omit<ActivityItem, 'id' | 'timestamp'>): Promise<void> {
  const item: ActivityItem = {
    ...entry,
    id: generateId('act'),
    timestamp: new Date().toISOString(),
  };
  await idbPut(STORES.activities, item);
}

export async function getExportsByUser(userId: string): Promise<ExportRecord[]> {
  const all = await idbGetAll<ExportRecord>(STORES.exports);
  return all
    .filter((e) => e.userId === userId)
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 40);
}

export async function logExport(entry: Omit<ExportRecord, 'id' | 'timestamp'>): Promise<ExportRecord> {
  const rec: ExportRecord = {
    ...entry,
    id: generateId('exp'),
    timestamp: new Date().toISOString(),
  };
  await idbPut(STORES.exports, rec);
  return rec;
}

export async function clearUserWorkspaceData(userId: string): Promise<void> {
  const projects = await getProjectsByOwner(userId);
  for (const p of projects) await deleteProject(p.id);
  const folders = await getFoldersByOwner(userId);
  for (const f of folders) await deleteFolder(f.id);
  const activities = await getActivitiesByUser(userId);
  for (const a of activities) await idbDelete(STORES.activities, a.id);
  const exports = await getExportsByUser(userId);
  for (const e of exports) await idbDelete(STORES.exports, e.id);
}
