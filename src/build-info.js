import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHA_PATTERN = /^[0-9a-f]{40}$/;
const SHORT_PATTERN = /^[0-9a-f]{6,40}$/;

function readHead(gitDir) {
  let head;
  try { head = String(fs.readFileSync(path.join(gitDir, 'HEAD'), 'utf8')).trim(); } catch { return {}; }
  if (SHA_PATTERN.test(head)) return { sha: head, branch: '' };
  const match = head.match(/^ref:\s*(.+)$/);
  if (!match) return {};
  const ref = match[1].trim();
  let sha = '';
  try { sha = String(fs.readFileSync(path.join(gitDir, ref), 'utf8')).trim(); } catch { /* ref lepas: coba packed-refs */ }
  if (!SHA_PATTERN.test(sha)) {
    try {
      const packed = String(fs.readFileSync(path.join(gitDir, 'packed-refs'), 'utf8'));
      const line = packed.split(/\r?\n/).find(entry => entry.endsWith(` ${ref}`) && SHA_PATTERN.test(entry.split(/\s+/)[0] || ''));
      if (line) sha = line.split(/\s+/)[0];
    } catch { /* packed-refs tidak ada */ }
  }
  return { sha: SHA_PATTERN.test(sha) ? sha : '', branch: ref.replace(/^refs\/heads\//, '') };
}

function resolveGitDir(rootDir) {
  const dotGit = path.join(rootDir, '.git');
  try {
    if (fs.statSync(dotGit).isFile()) {
      const target = String(fs.readFileSync(dotGit, 'utf8')).match(/^gitdir:\s*(.+)$/m);
      if (target) return path.resolve(rootDir, target[1].trim());
    }
  } catch { /* folder .git tidak ada */ }
  return dotGit;
}

/**
 * Identifikasi build yang sedang berjalan tanpa memanggil git, aman untuk panel tanpa binary git.
 * Urutan: override env -> checkout .git -> tidak diketahui.
 */
export function buildInfo({ env = process.env, rootDir = repoRoot } = {}) {
  const envSha = String(env.ARIA_BUILD_SHA || env.COMMIT_SHA || env.GITHUB_SHA || '').trim().toLowerCase();
  if (SHORT_PATTERN.test(envSha)) {
    return { sha: envSha, branch: String(env.ARIA_BUILD_BRANCH || env.GITHUB_REF_NAME || '').trim(), source: 'env' };
  }
  const { sha, branch } = readHead(resolveGitDir(rootDir));
  if (sha) return { sha, branch, source: 'git' };
  return { sha: '', branch: '', source: 'unknown' };
}

export function shortSha(sha) {
  const value = String(sha || '').trim().toLowerCase();
  return (SHA_PATTERN.test(value) || SHORT_PATTERN.test(value)) ? value.slice(0, 7) : '';
}

export function packageVersion({ rootDir = repoRoot } = {}) {
  try { return String(JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8')).version || ''); } catch { return ''; }
}

/** Teks status build untuk perintah .versi dan log startup. Tidak pernah menampilkan rahasia. */
export function describeBuild(info = buildInfo()) {
  const short = shortSha(info.sha);
  if (!short) return 'Build: tidak diketahui (folder jalan bukan checkout git; set ARIA_BUILD_SHA saat deploy agar terlihat)';
  return `Build: ${short}${info.branch ? ` · branch ${info.branch}` : ''} · sumber ${info.source === 'env' ? 'ARIA_BUILD_SHA' : 'git'}`;
}
