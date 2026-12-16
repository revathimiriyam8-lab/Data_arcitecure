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
