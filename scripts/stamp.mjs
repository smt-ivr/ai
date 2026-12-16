// Runs before every deploy (wrangler [build]): writes which commit is being published into src/build-info.js,
// so the admin page can show the version and when it went out. It never fails the deploy.
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const git = (args) => { try { return execSync(`git ${args}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch { return ''; } };
try {
  const info = {
    commit: (git('rev-parse HEAD') || process.env.WORKERS_CI_COMMIT_SHA || '').slice(0, 7),
    message: git('log -1 --format=%s') || process.env.WORKERS_CI_COMMIT_MESSAGE || '',
    committedAt: Number(git('log -1 --format=%ct')) * 1000 || null,
    count: Number(git('rev-list --count HEAD')) || null,
    builtAt: Date.now(),
  };
  writeFileSync(new URL('../src/build-info.js', import.meta.url), `// Written by scripts/stamp.mjs on deploy. The copy in git is a placeholder.\nexport const BUILD = ${JSON.stringify(info)};\n`);
  console.log('[stamp]', info.commit, info.message.slice(0, 80));
} catch (err) { console.log('[stamp] skipped:', err?.message || err); }
