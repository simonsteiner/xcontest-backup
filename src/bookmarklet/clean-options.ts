/**
 * The panel's "Also save a copy without personal data" choice, off until the pilot ticks it
 * (src/core/clean.ts, ADR 0005), and the contributor ID that goes into each
 * cleaned archive's manifest.
 */

import { isContributorId, newContributorId, type CleanOptions } from '../core/clean.ts';

export const CLEAN_FIELDSET = `
<fieldset class="option clean" hidden>
  <label><input type="checkbox" name="clean"> Also save a copy without personal data</label>
  <div class="more" hidden>
    <p>Pilot, co-pilot, competition ID, glider registration, site, logger serial, comments, task and signature go; the track stays whole. Each flight is named after its date and content, and the season saves as xcontest-&lt;year&gt;-clean.zip, beside the export as XContest sent it, which stays your backup.</p>
    <p>Pseudonymous, not anonymous: each flight can still be matched to its public XContest flight by its date and track. Once you share the files, you can't take them back.</p>
    <p>Contributor ID <code class="contributor"></code>, kept in this browser and written into each manifest.json: it lets whoever you share the files with delete them on request, and names no one.</p>
  </div>
</fieldset>`;

export interface CleanChoice {
  /** What the pilot chose: options to clean with, or undefined to save exports as they come. */
  read(): CleanOptions | undefined;
  /** For the report: `on` or `off`. The ID stays out of it, as reports get posted. */
  describe(): string;
  /** Locked while a run is going. */
  lock(locked: boolean): void;
  show(): void;
}

const KEY = 'xcontest-backup:contributor';

export function cleanChoice(root: ShadowRoot, version: string): CleanChoice {
  const fieldset = root.querySelector<HTMLFieldSetElement>('.clean')!;
  const more = fieldset.querySelector<HTMLElement>('.more')!;
  const clean = fieldset.querySelector<HTMLInputElement>('input[name="clean"]')!;
  let contributor: string | undefined;
  clean.onchange = () => {
    contributor ??= storedId();
    fieldset.querySelector('.contributor')!.textContent = contributor;
    more.hidden = !clean.checked;
  };

  return {
    read: () =>
      clean.checked
        ? { contributor: (contributor ??= storedId()), tool: `xcontest-backup ${version}` }
        : undefined,
    describe: () => (clean.checked ? 'on' : 'off'),
    lock: (locked) => (fieldset.disabled = locked),
    show: () => (fieldset.hidden = false),
  };
}

/**
 * The ID this browser keeps for xcontest.org, or a new one kept from now on.
 * Where storage is refused (a private window may), a new one for this run.
 */
function storedId(): string {
  try {
    const saved = localStorage.getItem(KEY);
    if (isContributorId(saved)) return saved;
    const id = newContributorId();
    localStorage.setItem(KEY, id);
    return id;
  } catch {
    return newContributorId();
  }
}
