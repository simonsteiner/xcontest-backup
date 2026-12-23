/**
 * The panel's "Also publish on Free Flight Database" choice (ADR 0006), off
 * until the pilot ticks it, and the release under CC0 the database asks for.
 * Neither is remembered: publishing is decided for each run.
 */

import { FREE_FLIGHT_DB } from '../core/upload.ts';

export const UPLOAD_FIELDSET = `
<fieldset class="option upload" hidden>
  <label><input type="checkbox" name="upload"> Also publish on Free Flight Database</label>
  <div class="more" hidden>
    <p>Sends every flight of the ticked seasons to <a href="${FREE_FLIGHT_DB}" target="_blank" rel="noopener noreferrer">free-flight-db.org</a>, a public database, listed as Anonymous. That includes flights that aren't public on XContest. Your name, logger serial, comments and task are removed first; the whole track, takeoff and landing stay.</p>
    <p>Pseudonymous, not anonymous: anyone can match a flight to your public XContest flight by its date and track. Copies others have downloaded can't be taken back.</p>
    <p>Each season also saves xcontest-&lt;year&gt;-free-flight-db.csv with the links of your flights. Keep it: you need the links to ask for a <a href="${FREE_FLIGHT_DB}/privacy#removal" target="_blank" rel="noopener noreferrer">removal</a>.</p>
    <label><input type="checkbox" name="cc0"> <span>I have the right to share these flights, and release them into the public domain (<a href="https://creativecommons.org/publicdomain/zero/1.0/" target="_blank" rel="noopener noreferrer">CC0</a>).</span></label>
  </div>
</fieldset>`;

export interface UploadChoice {
  /** `on` only once the pilot has also agreed to CC0; `unagreed` while they have not. */
  read(): 'off' | 'unagreed' | 'on';
  /** Locked while a run is going. */
  lock(locked: boolean): void;
  show(): void;
}

export function uploadChoice(root: ShadowRoot, onChange: () => void): UploadChoice {
  const fieldset = root.querySelector<HTMLFieldSetElement>('.upload')!;
  const more = fieldset.querySelector<HTMLElement>('.more')!;
  const upload = fieldset.querySelector<HTMLInputElement>('input[name="upload"]')!;
  const cc0 = fieldset.querySelector<HTMLInputElement>('input[name="cc0"]')!;
  upload.onchange = () => {
    more.hidden = !upload.checked;
    onChange();
  };
  cc0.onchange = onChange;

  return {
    read: () => (!upload.checked ? 'off' : cc0.checked ? 'on' : 'unagreed'),
    lock: (locked) => (fieldset.disabled = locked),
    show: () => (fieldset.hidden = false),
  };
}
