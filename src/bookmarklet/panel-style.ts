/**
 * The panel's CSS. It lives in a shadow root, so XContest's styles don't
 * reach in and ours don't leak out. Our own palette, a spruce green on cool
 * paper: nothing borrowed from XContest's look.
 */
export const STYLE = `
:host { all: initial; }
.panel {
  --ink: #17201c; --muted: #4f5d56; --ground: #f3f6f3; --line: #d2dbd5;
  --accent: #1d6a4f; --accent-hover: #175a42; --on-accent: #f2f7f4; --error: #9b3123;
  /* fit.ts sets the --fit-* values on a phone showing a page zoomed out. */
  position: fixed; z-index: 2147483647; zoom: var(--fit-zoom, 1);
  top: var(--fit-top, 12px); right: var(--fit-right, 12px); left: var(--fit-left, auto);
  box-sizing: border-box; width: var(--fit-width, min(400px, calc(100vw - 24px)));
  max-height: var(--fit-max-height, calc(100vh - 24px));
  overflow: auto; overscroll-behavior: contain; padding: 16px 18px 12px;
  background: var(--ground); color: var(--ink); border-radius: 14px;
  box-shadow: 0 12px 32px rgb(16 32 24 / 0.22), 0 2px 6px rgb(16 32 24 / 0.12);
  font: 14px/1.45 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  text-align: left; color-scheme: light;
}
.panel *, .panel *::before { box-sizing: border-box; }
::selection { background: #cfe5d9; }
header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
h2 { margin: 0; font-size: 16px; font-weight: 650; letter-spacing: -0.01em; }
p { margin: 8px 0 0; max-width: 62ch; }
.lead[data-tone='error'] { color: var(--error); font-weight: 550; }
.hint { color: var(--muted); font-size: 13px; }
ul { list-style: none; margin: 12px 0 0; padding: 0; border-top: 1px solid var(--line); }
li { display: flex; align-items: center; justify-content: space-between; gap: 12px;
  min-height: 44px; border-bottom: 1px solid var(--line); }
li label { display: flex; align-items: center; gap: 10px; min-height: 44px; flex: none; cursor: pointer; }
input[type='checkbox'] { flex: none; width: 18px; height: 18px; margin: 0; accent-color: var(--accent); cursor: inherit; }
.year { font-size: 18px; font-weight: 650; font-variant-numeric: tabular-nums; letter-spacing: -0.01em; }
.tag { color: var(--muted); font-size: 12px; }
.status { min-width: 0; color: var(--muted); font-size: 13px; text-align: right;
  font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.status[data-tone='done'] { color: var(--accent); font-weight: 550; }
.status[data-tone='error'] { color: var(--error); font-weight: 550; }
.status[data-tone='busy'] { color: var(--ink); }
.option { margin: 12px 0 0; padding: 0; border: 0; min-width: 0; }
.option label { display: flex; align-items: center; gap: 10px; min-height: 40px; cursor: pointer; }
.option .more { margin-left: 28px; }
.option .more p { margin: 4px 0 0; color: var(--muted); font-size: 13px; }
.option .more label { margin-top: 6px; }
.option a { color: var(--accent); }
.option code { font-size: 12px; user-select: all; }
.option:disabled label { cursor: not-allowed; opacity: 0.55; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
button { font: inherit; min-height: 44px; padding: 0 16px; border-radius: 10px; cursor: pointer;
  transition: background-color 150ms ease-out, color 150ms ease-out; }
button:disabled { cursor: not-allowed; opacity: 0.55; }
button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.go { border: 0; background: var(--accent); color: var(--on-accent); font-weight: 600; }
.go:hover:not(:disabled) { background: var(--accent-hover); }
.go[data-stop] { background: var(--ink); }
.alt, .copy { border: 1px solid var(--line); background: transparent; color: var(--ink); }
.alt:hover:not(:disabled), .copy:hover:not(:disabled) { background: #e6ece8; }
.close { display: grid; place-items: center; width: 44px; padding: 0; margin: -10px -12px 0 0;
  border: 0; background: transparent; color: var(--muted); }
.close:hover:not(:disabled) { color: var(--ink); background: #e6ece8; }
footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
  gap: 4px 12px; margin-top: 14px; color: var(--muted); font-size: 12px; }
footer .copy { padding: 0 12px; font-size: 12px; }
.update { flex-basis: 100%; color: var(--accent); font-weight: 600; }
[hidden] { display: none !important; }
@media (prefers-reduced-motion: reduce) { button { transition: none; } }
`;
