import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const SPECS = {
  naze: { env: 'NAZE_API_KEY', prefix: 'nz_live_', label: 'NaZe' },
  dkey: { env: 'DKEY_API_KEY', prefixes: ['dkeysk-bansos-', 'sk-bansos-'], label: 'DKEY' },
};
const locks = new Map();

export function keySpec(provider) { return SPECS[String(provider || '').toLowerCase()] || null; }
export function validatePrivateKey(provider, value) {
  const spec = keySpec(provider);
  if (!spec) return 'Provider tidak dikenal.';
  const key = String(value || '').trim();
  if (key.length < 16 || key.length > 512 || /\\s/.test(key) || /[\\u0000-\\u001f\\u007f]/.test(key)) return 'Format key tidak valid.';
  const prefixes = spec.prefixes || [spec.prefix];
  if (!prefixes.some(prefix => key.startsWith(prefix))) return `Format prefix ${prefixes.join(' atau ')} tidak cocok.`;
  return null;
}

export async function storePrivateKey(provider, value, envPath = path.resolve(process.cwd(), '.env')) {
  const spec = keySpec(provider);
  const error = validatePrivateKey(provider, value);
  if (error) throw new Error(error);
  const key = String(value).trim();
  const target = path.resolve(envPath);
  const prior = locks.get(target) || Promise.resolve();
  let unlock;
  const current = new Promise(resolve => { unlock = resolve; });
  const queued = prior.then(() => current);
  locks.set(target, queued);
  await prior;
  try {
    let mode = 0o600;
    let content = '';
    try {
      const stat = await fs.lstat(target);
      if (stat.isSymbolicLink() || !stat.isFile()) throw new Error('File .env bukan berkas biasa; key tidak disimpan.');
      mode = stat.mode & 0o777;
      content = await fs.readFile(target, 'utf8');
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
    const lines = content.split(/\\r?\\n/);
    const assignment = `${spec.env}=${key}`;
    let found = false;
    const rewritten = lines.map(line => {
      if (new RegExp(`^\\\\s*(?:export\\\\s+)?${spec.env}\\\\s*=`).test(line)) {
        if (found) return null;
        found = true;
        return assignment;
      }
      return line;
    }).filter(line => line !== null);
    if (!found) {
      while (rewritten.length && rewritten.at(-1) === '') rewritten.pop();
      rewritten.push(assignment);
    }
    const output = `${rewritten.join('\\n').replace(/\\n*$/, '\\n')}`;
    const dir = path.dirname(target);
    const temp = path.join(dir, `.env.${randomUUID()}.tmp`);
    try {
      await fs.writeFile(temp, output, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
      await fs.chmod(temp, Math.min(mode, 0o600));
      await fs.rename(temp, target);
      await fs.chmod(target, 0o600);
    } catch (e) {
      await fs.unlink(temp).catch(() => {});
      throw e;
    }
    process.env[spec.env] = key;
    return { env: spec.env, label: spec.label };
  } finally {
    unlock();
    if (locks.get(target) === queued) locks.delete(target);
  }
}

export function maskKey(value) {
  const s = String(value || '');
  if (!s) return 'belum disetel';
  if (s.length <= 8) return '••••';
  return `${s.slice(0, 4)}••••••••${s.slice(-4)}`;
}
