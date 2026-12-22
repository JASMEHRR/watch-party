// Remembers where this device got a movie from, so a reload can pick it back up
// instead of downloading it again from friends.
// Links: saved as text. Files: Chrome and Edge can keep a file handle in IndexedDB;
// after a reload it needs one click (permission) but no file dialog.

interface PermissionCapable {
  queryPermission(opts: { mode: 'read' }): Promise<PermissionState>;
  requestPermission(opts: { mode: 'read' }): Promise<PermissionState>;
  getFile(): Promise<File>;
  name: string;
}

type OpenPicker = (opts: {
  types?: Array<{ description: string; accept: Record<string, string[]> }>;
  excludeAcceptAllOption?: boolean;
  multiple?: boolean;
}) => Promise<PermissionCapable[]>;

export type FileHandle = PermissionCapable;

export function canRememberFiles(): boolean {
  return typeof (window as unknown as { showOpenFilePicker?: OpenPicker }).showOpenFilePicker === 'function';
}

/** Opens the system file dialog and returns the file plus a handle that can be remembered. Null if cancelled. */
export async function pickVideoFile(): Promise<{ file: File; handle: FileHandle } | null> {
  const picker = (window as unknown as { showOpenFilePicker: OpenPicker }).showOpenFilePicker;
  try {
    const [handle] = await picker({
      types: [{ description: 'Video or music', accept: { 'video/*': ['.mp4', '.m4v', '.mkv', '.webm', '.mov'], 'audio/*': ['.mp3', '.m4a', '.aac', '.flac', '.wav', '.ogg', '.opus'] } }],
      multiple: false,
    });
    return { file: await handle.getFile(), handle };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return null;
    throw err;
  }
}

const DB_NAME = 'watch-party';
const STORE = 'file-handles';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB unavailable'));
  });
}

async function withStore<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB error'));
    });
  } finally {
    db.close();
  }
}

/** The Downloads folder the person picked is kept under its own key, next to the latest movie's file. */
const FOLDER_KEY = '__downloads-folder__';

/** Keeps only the latest movie's handle (and the Downloads folder). */
export async function rememberFile(movieId: string, handle: FileHandle): Promise<void> {
  try {
    await withStore('readwrite', (s) => s.delete(IDBKeyRange.upperBound(FOLDER_KEY, true)));
    await withStore('readwrite', (s) => s.delete(IDBKeyRange.lowerBound(FOLDER_KEY, true)));
    await withStore('readwrite', (s) => s.put(handle, movieId));
  } catch {
    // Not fatal: the person just picks the file again after a reload.
  }
}

export async function recallFile(movieId: string): Promise<FileHandle | null> {
  try {
    return ((await withStore('readonly', (s) => s.get(movieId))) as FileHandle | undefined) ?? null;
  } catch {
    return null;
  }
}

export function rememberLink(movieId: string, url: string): void {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith('wp-link-')) localStorage.removeItem(key);
    }
    localStorage.setItem(`wp-link-${movieId}`, url);
  } catch {
    // Not fatal.
  }
}

export function recallLink(movieId: string): string | null {
  return localStorage.getItem(`wp-link-${movieId}`);
}

/** A folder on this PC the person picked on the Downloads page (Chrome and Edge on a computer). */
export interface DownloadsFolder extends FileSystemDirectoryHandle {
  queryPermission(opts: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission(opts: { mode: 'readwrite' }): Promise<PermissionState>;
}

export function canPickFolder(): boolean {
  return typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';
}

/** Asks for a folder to save movies in. Null when the person cancels. */
export async function pickFolder(): Promise<DownloadsFolder | null> {
  const picker = (window as unknown as { showDirectoryPicker?: (o?: object) => Promise<DownloadsFolder> }).showDirectoryPicker;
  if (!picker) return null;
  try {
    const dir = await picker({ id: 'onepieceit-movies', mode: 'readwrite', startIn: 'videos' });
    await withStore('readwrite', (s) => s.put(dir, FOLDER_KEY)).catch(() => undefined);
    return dir;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return null;
    throw err;
  }
}

/** The folder picked last time, if the browser still has it. */
export async function recallFolder(): Promise<DownloadsFolder | null> {
  try {
    return ((await withStore('readonly', (s) => s.get(FOLDER_KEY))) as DownloadsFolder | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function forgetFolder(): Promise<void> {
  await withStore('readwrite', (s) => s.delete(FOLDER_KEY)).catch(() => undefined);
}
