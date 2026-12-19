/**
 * Where the panel puts each season's ZIP.
 *
 * On Chromium, the File System Access folder picker: every ZIP lands in one
 * folder the pilot chooses, and the names already there let a second run skip
 * what the first one saved. Elsewhere, each ZIP is an ordinary download.
 */

import type { Save } from '../core/download.ts';

/**
 * The part of FileSystemDirectoryHandle we use. Spelled out here because the
 * picker isn't in TypeScript's DOM types, and so tests can pass a fake.
 */
export interface Folder {
  readonly name: string;
  values(): AsyncIterable<{ readonly kind: 'file' | 'directory'; readonly name: string }>;
  getFileHandle(
    name: string,
    options: { create: true },
  ): Promise<{
    createWritable(): Promise<{
      write(data: Uint8Array<ArrayBuffer>): Promise<void>;
      close(): Promise<void>;
      abort(): Promise<void>;
    }>;
  }>;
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

/** The names of the files directly in `folder`, for downloadSeasons' `saved`. */
export async function namesIn(folder: Folder): Promise<string[]> {
  const names: string[] = [];
  for await (const entry of folder.values()) if (entry.kind === 'file') names.push(entry.name);
  return names;
}

/**
 * Write each ZIP into `folder`, replacing a file of the same name. The browser
 * writes to a temporary file and swaps it in on close, so a run cut off
 * halfway leaves no half-written ZIP to be skipped as done next time.
 */
export function saveToFolder(folder: Folder): Save {
  return async (name, bytes) => {
    const file = await folder.getFileHandle(name, { create: true });
    const out = await file.createWritable();
    try {
      await out.write(bytes.slice());
    } catch (err) {
      await out.abort().catch(() => {});
      throw err;
    }
    await out.close();
  };
}

/** An ordinary download, named by the server. The browser may ask once to allow several. */
export const saveAsDownload: Save = async (name, bytes) => {
  const url = URL.createObjectURL(new Blob([bytes.slice()], { type: 'application/zip' }));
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
