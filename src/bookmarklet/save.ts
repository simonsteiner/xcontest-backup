/**
 * Where the panel puts each season's ZIP.
 *
 * On Chromium, the File System Access folder picker: every ZIP lands in one
 * folder the pilot chooses, and the names already there let a second run skip
 * what the first one saved. Elsewhere, each ZIP is an ordinary download.
 */

import type { Save, SavedFile } from '../core/download.ts';

/**
 * The part of FileSystemDirectoryHandle we use. Spelled out here because the
 * picker isn't in TypeScript's DOM types, and so tests can pass a fake.
 */
export interface Folder {
  readonly name: string;
  values(): AsyncIterable<
    | { readonly kind: 'directory'; readonly name: string }
    | {
        readonly kind: 'file';
        readonly name: string;
        getFile(): Promise<{ readonly size: number; readonly lastModified: number }>;
      }
  >;
  getFileHandle(
    name: string,
    options?: { create: boolean },
  ): Promise<{
    getFile(): Promise<{ arrayBuffer(): Promise<ArrayBuffer> }>;
    createWritable(): Promise<{
      write(data: Uint8Array<ArrayBuffer>): Promise<void>;
      close(): Promise<void>;
      abort(): Promise<void>;
    }>;
  }>;
  removeEntry(name: string): Promise<void>;
}

type Picker = (options: { id: string; mode: 'readwrite'; startIn: 'downloads' }) => Promise<Folder>;

/** Whether this browser has the folder picker (Chromium on a desktop, in a secure page). */
export function canPickFolder(): boolean {
  return (
    typeof (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker ===
    'function'
  );
}

/**
 * Ask the pilot for a folder, or undefined when they cancel. Call it straight
 * from a click: the browser only shows the picker for a user gesture.
 */
export async function pickFolder(): Promise<Folder | undefined> {
  const picker = (window as unknown as { showDirectoryPicker: Picker }).showDirectoryPicker;
  try {
    // `id` makes Chromium open the same folder next time.
    return await picker({ id: 'xcontest-backup', mode: 'readwrite', startIn: 'downloads' });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return undefined;
    throw err;
  }
}

/**
 * The files directly in `folder`, for downloadSeasons' `saved`. An empty file
 * is left out: a write the browser never finished leaves one behind, and it
 * must not pass for a saved season.
 */
export async function filesIn(folder: Folder): Promise<SavedFile[]> {
  const files: SavedFile[] = [];
  for await (const entry of folder.values()) {
    if (entry.kind !== 'file') continue;
    const { size, lastModified } = await entry.getFile();
    if (size > 0) files.push({ name: entry.name, modified: lastModified });
  }
  return files;
}

/** Read a file of `folder`, for downloadSeasons' `upload`. */
export async function readFrom(folder: Folder, name: string): Promise<Uint8Array> {
  const file = await (await folder.getFileHandle(name)).getFile();
  return new Uint8Array(await file.arrayBuffer());
}

/**
 * Write each ZIP into `folder`, replacing a file of the same name. The browser
 * writes to a temporary file and swaps it in on close. Asking for the file
 * creates it empty, though, so a failed write removes a file it created
 * rather than leave it to be skipped as done next time.
 */
export function saveToFolder(folder: Folder): Save {
  return async (name, bytes) => {
    const existed = await folder.getFileHandle(name).then(
      () => true,
      () => false,
    );
    try {
      const out = await (await folder.getFileHandle(name, { create: true })).createWritable();
      try {
        await out.write(bytes);
      } catch (err) {
        await out.abort().catch(() => {});
        throw err;
      }
      await out.close();
    } catch (err) {
      if (!existed) await folder.removeEntry(name).catch(() => {});
      throw err;
    }
  };
}

/** An ordinary download, named by the server. The browser may ask once to allow several. */
export const saveAsDownload: Save = async (name, bytes) => {
  const type = name.endsWith('.csv') ? 'text/csv' : 'application/zip';
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
  // The download has started by then; the bytes only need to outlive it.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
};
