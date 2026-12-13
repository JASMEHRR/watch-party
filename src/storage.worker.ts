/// <reference lib="webworker" />
export {};
// Saves downloaded movie pieces in the browser's private file storage (OPFS).
// Sync access handles write in place, so a 20 GB file never gets copied around.

type WorkerRequest =
  | { id: number; op: 'open'; name: string }
  | { id: number; op: 'write'; offset: number; data: ArrayBuffer }
  | { id: number; op: 'read'; offset: number; length: number }
  | { id: number; op: 'close' }
  | { id: number; op: 'prune'; keep: string };

interface IterableDir extends FileSystemDirectoryHandle {
  keys(): AsyncIterableIterator<string>;
}

let handle: FileSystemSyncAccessHandle | null = null;
let writesSinceFlush = 0;

async function moviesDir(): Promise<IterableDir> {
  const root = await navigator.storage.getDirectory();
  return (await root.getDirectoryHandle('movies', { create: true })) as IterableDir;
}

function closeHandle(): void {
  if (!handle) return;
  try {
    handle.flush();
  } finally {
    handle.close();
    handle = null;
  }
}

async function run(msg: WorkerRequest): Promise<{ data?: unknown; transfer?: Transferable[] }> {
  switch (msg.op) {
    case 'open': {
      closeHandle();
      const dir = await moviesDir();
      const file = await dir.getFileHandle(msg.name, { create: true });
      try {
        handle = await file.createSyncAccessHandle();
      } catch (err) {
        throw new Error(
          'This movie is already open in another tab of this browser. Close the other tab and reload. ' +
            `(${err instanceof Error ? err.message : String(err)})`,
        );
      }
      return { data: { size: handle.getSize() } };
    }
    case 'write': {
      if (!handle) throw new Error('Storage is not open');
      const bytes = new Uint8Array(msg.data);
      const written = handle.write(bytes, { at: msg.offset });
      if (written !== bytes.byteLength) throw new Error(`Short write: ${written} of ${bytes.byteLength}`);
      if (++writesSinceFlush >= 16) {
        handle.flush();
        writesSinceFlush = 0;
      }
      return {};
    }
    case 'read': {
      if (!handle) throw new Error('Storage is not open');
      const buf = new Uint8Array(msg.length);
      const n = handle.read(buf, { at: msg.offset });
      if (n !== msg.length) throw new Error(`Short read: ${n} of ${msg.length}`);
      return { data: buf.buffer, transfer: [buf.buffer] };
    }
    case 'close':
      closeHandle();
      return {};
    case 'prune': {
      const dir = await moviesDir();
      const names: string[] = [];
      for await (const name of dir.keys()) names.push(name);
      for (const name of names) {
        if (name !== msg.keep) await dir.removeEntry(name).catch(() => undefined);
      }
      return {};
    }
  }
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  try {
    const { data, transfer } = await run(msg);
    (self as unknown as DedicatedWorkerGlobalScope).postMessage({ id: msg.id, ok: true, data }, transfer ?? []);
  } catch (err) {
    (self as unknown as DedicatedWorkerGlobalScope).postMessage({
      id: msg.id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
