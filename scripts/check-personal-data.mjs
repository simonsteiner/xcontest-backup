// Refuse to commit a pilot's own data: an export, a loose track, a saved
// session, or anything in the folders that hold them (AGENTS.md: never commit
// real exports, IGC files or cookies). Fixtures are hand-written .mjs files, so
// no real .igc or .zip belongs in the repo. A lefthook pre-commit job:
//
//   node scripts/check-personal-data.mjs <staged files>
//
// .gitignore keeps these out of `git add .`; this catches `git add -f` and a
// file someone renamed. Tests: test/personal-data.test.mjs.
import { fileURLToPath } from 'node:url';

const RULES = [
  [/\.(igc|zip)$/i, 'an IGC track or an export'],
  [/(^|\/)session\.json$/, 'a saved XContest session'],
  [/^(dist|backups)\//, 'in a folder that holds exports'],
  // .gitignore ignores this one at any depth.
  [/(^|\/)\.xcontest-backup\//, 'in a folder that holds sessions'],
];

/** The staged paths that look like personal data, each with why. */
export function personalData(paths) {
  return paths.flatMap((path) => {
    const rule = RULES.find(([pattern]) => pattern.test(path.replaceAll('\\', '/')));
    return rule ? [`${path}: ${rule[1]}`] : [];
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const found = personalData(process.argv.slice(2));
  if (found.length > 0) {
    console.error(
      `These look like a pilot's own data, which never goes in the repo:\n  ${found.join('\n  ')}\n` +
        'Unstage them (git restore --staged <file>). Tests use the invented fixtures in test/.',
    );
    process.exit(1);
  }
}
