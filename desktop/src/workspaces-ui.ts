// The Workspaces section of the panel: list, open, edit (remove items, add links or folders), delete, save new.
export interface WsItem {
  type: 'app' | 'url' | 'folder' | 'file';
  target: string;
  title?: string;
  rect?: { x: number; y: number; w: number; h: number } | null;
  maximized?: boolean;
}
export interface Workspace {
  id: string;
  name: string;
  items: WsItem[];
}
export interface WorkspaceDoor {
  list(): Promise<{ available: boolean; error: string | null; list: Workspace[] }>;
  saveNow(name: string, extras: WsItem[]): Promise<Workspace>;
  setItems(id: string, items: WsItem[]): Promise<Workspace>;
  remove(id: string): Promise<void>;
  open(id: string): Promise<{ name: string; started: number; placed: number }>;
}

const $ = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el;
};
const errorText = (err: unknown): string => (err instanceof Error ? err.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(err));

/** What an item is, in a few words. */
function label(it: WsItem): string {
  if (it.type === 'app') return `${it.title || it.target.split('\\').pop()} (${(it.target.split('\\').pop() || '').replace(/\.exe$/i, '')})`;
  return it.target;
}

/** A typed line becomes a link (http...) or a folder/file path; anything else is refused. */
export function parseExtra(line: string): WsItem | null {
  const t = line.trim();
  if (/^https?:\/\/\S+$/i.test(t)) return { type: 'url', target: t };
  if (/^[a-z]:\\/i.test(t) || /^\\\\/.test(t)) return { type: /\.[a-z0-9]{1,5}$/i.test(t) ? 'file' : 'folder', target: t };
  if (/^[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(t)) return { type: 'url', target: `https://${t}` };
  return null;
}

export function setupWorkspaces(door: WorkspaceDoor): { refresh(): Promise<void>; openByName(q: string): Promise<string> } {
  let list: Workspace[] = [];
  const editing = new Set<string>();
  const note = (t: string): void => {
    $('ws-note').textContent = t;
  };

  async function open(ws: Workspace): Promise<string> {
    note(`Opening ${ws.name}...`);
    try {
      const r = await door.open(ws.id);
      const msg = `Opened ${r.name}: ${r.started} started, ${r.placed} ${r.placed === 1 ? 'window' : 'windows'} put in place.`;
      note(msg);
      return msg;
    } catch (err) {
      const msg = `Could not open ${ws.name}: ${errorText(err)}`;
      note(msg);
      return msg;
    }
  }

  function render(): void {
    const box = $('ws-list');
    box.replaceChildren();
    if (!list.length) {
      const p = document.createElement('p');
      p.className = 'hint';
      p.textContent = 'No workspaces yet. Arrange your windows, type a name below and save.';
      box.append(p);
      return;
    }
    for (const ws of list) {
      const card = document.createElement('div');
      card.className = 'ws';
      const head = document.createElement('div');
      head.className = 'ws-head';
      const name = document.createElement('b');
      name.textContent = ws.name;
      const count = document.createElement('small');
      count.textContent = ` ${ws.items.length} ${ws.items.length === 1 ? 'item' : 'items'}`;
      name.append(count);
      const openBtn = document.createElement('button');
      openBtn.type = 'button';
      openBtn.className = 'open';
      openBtn.textContent = 'Open';
      openBtn.addEventListener('click', () => void open(ws));
      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.textContent = editing.has(ws.id) ? 'Done' : 'Edit';
      editBtn.setAttribute('aria-expanded', String(editing.has(ws.id)));
      editBtn.addEventListener('click', () => {
        if (editing.has(ws.id)) editing.delete(ws.id);
        else editing.add(ws.id);
        render();
      });
      head.append(name, openBtn, editBtn);
      card.append(head);
      if (editing.has(ws.id)) {
        const ul = document.createElement('ul');
        ul.className = 'ws-items';
        ws.items.forEach((it, i) => {
          const li = document.createElement('li');
          const span = document.createElement('span');
          span.textContent = label(it);
          span.title = it.target;
          const x = document.createElement('button');
          x.type = 'button';
          x.textContent = 'Remove';
          x.setAttribute('aria-label', `Remove ${label(it)}`);
          x.addEventListener('click', () => void change(ws, ws.items.filter((_, j) => j !== i)));
          li.append(span, x);
          ul.append(li);
        });
        const add = document.createElement('form');
        add.className = 'ws-add';
        const input = document.createElement('input');
        input.placeholder = 'Add a link or folder path';
        input.setAttribute('aria-label', `Add a link or folder to ${ws.name}`);
        const addBtn = document.createElement('button');
        addBtn.type = 'submit';
        addBtn.textContent = 'Add';
        add.append(input, addBtn);
        add.addEventListener('submit', (e) => {
          e.preventDefault();
          const it = parseExtra(input.value);
          if (!it) return note('That is not a link (https://...) or a folder path (C:\\...).');
          void change(ws, [...ws.items, it]);
        });
        const del = document.createElement('button');
        del.type = 'button';
        del.textContent = `Delete ${ws.name}`;
        del.style.margin = '0 12px 12px';
        del.addEventListener('click', () => {
          if (!confirm(`Delete the workspace ${ws.name}? The apps themselves are not touched.`)) return;
          void door.remove(ws.id).then(refresh);
        });
        card.append(ul, add, del);
      }
      $('ws-list').append(card);
    }
  }

  async function change(ws: Workspace, items: WsItem[]): Promise<void> {
    try {
      await door.setItems(ws.id, items);
      note('');
      await refresh();
    } catch (err) {
      note(`Could not change ${ws.name}: ${errorText(err)}`);
    }
  }

  async function refresh(): Promise<void> {
    try {
      const r = await door.list();
      list = r.list;
      if (!r.available) note(`Workspaces cannot reach Windows here: ${r.error ?? 'unknown reason'}`);
      render();
    } catch (err) {
      note(`Could not read workspaces: ${errorText(err)}`);
    }
  }

  $('ws-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('ws-name') as HTMLInputElement;
    const name = input.value.trim();
    if (!name) return note('Type a name first.');
    void door
      .saveNow(name, [])
      .then((ws) => {
        input.value = '';
        editing.add(ws.id);
        note(`Saved ${ws.name} with ${ws.items.length} ${ws.items.length === 1 ? 'item' : 'items'}. Add links or folders below if you like.`);
        return refresh();
      })
      .catch((err: unknown) => note(`Could not save: ${errorText(err)}`));
  });

  void refresh();
  return {
    refresh,
    /** Opens the workspace whose name best matches, for Jarvis and gestures. */
    async openByName(q: string): Promise<string> {
      await refresh();
      const s = q.trim().toLowerCase();
      const ws = list.find((w) => w.name.toLowerCase() === s) ?? list.find((w) => w.name.toLowerCase().includes(s) || s.includes(w.name.toLowerCase()));
      if (!ws) return `No workspace called ${q}. Saved ones: ${list.map((w) => w.name).join(', ') || 'none yet'}.`;
      return open(ws);
    },
  };
}
