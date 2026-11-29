import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { FileNode } from '../types/workspace';

interface OfflineDB extends DBSchema {
  files: {
    key: string;
    value: {
      path: string;
      content: string;
      updatedAt: number;
      pendingSync: boolean;
    };
  };
  meta: {
    key: string;
    value: any;
  };
}

let dbPromise: Promise<IDBPDatabase<OfflineDB>> | null = null;

function getDB() {
  if (!dbPromise) {
    dbPromise = openDB<OfflineDB>('agy_md_offline', 1, {
      upgrade(db) {
        db.createObjectStore('files', { keyPath: 'path' });
        db.createObjectStore('meta');
      },
    });
  }
  return dbPromise;
}

export async function cacheTree(tree: FileNode): Promise<void> {
  try {
    const db = await getDB();
    await db.put('meta', tree, 'tree');
  } catch (err) {
    console.warn('Failed to cache tree offline', err);
  }
}

export async function getCachedTree(): Promise<FileNode | null> {
  try {
    const db = await getDB();
    const tree = await db.get('meta', 'tree');
    return tree || null;
  } catch (err) {
    return null;
  }
}

export async function cacheFile(path: string, content: string, pendingSync = false): Promise<void> {
  try {
    const db = await getDB();
    await db.put('files', {
      path,
      content,
      updatedAt: Date.now(),
      pendingSync,
    });
  } catch (err) {
    console.warn('Failed to cache file offline', err);
  }
}

export async function getCachedFile(path: string): Promise<string | null> {
  try {
    const db = await getDB();
    const entry = await db.get('files', path);
    return entry ? entry.content : null;
  } catch (err) {
    return null;
  }
}

export async function getPendingSyncFiles(): Promise<Array<{ path: string; content: string }>> {
  try {
    const db = await getDB();
    const all = await db.getAll('files');
    return all.filter((f) => f.pendingSync).map((f) => ({ path: f.path, content: f.content }));
  } catch (err) {
    return [];
  }
}

export async function markFileSynced(path: string): Promise<void> {
  try {
    const db = await getDB();
    const entry = await db.get('files', path);
    if (entry) {
      entry.pendingSync = false;
      await db.put('files', entry);
    }
  } catch (err) {
    console.warn('Failed to update sync flag', err);
  }
}
