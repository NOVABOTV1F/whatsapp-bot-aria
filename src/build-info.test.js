import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { buildInfo, describeBuild, shortSha } from './build-info.js';

const SHA = '0123456789abcdef0123456789abcdef01234567';

async function gitFixture({ head, looseRef, packed } = {}) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'aria-build-'));
  await fs.mkdir(path.join(dir, '.git'), { recursive: true });
  if (head !== undefined) await fs.writeFile(path.join(dir, '.git', 'HEAD'), head);
  if (looseRef) {
    await fs.mkdir(path.join(dir, '.git', ...looseRef.ref.split('/').slice(0, -1)), { recursive: true });
    await fs.writeFile(path.join(dir, '.git', ...looseRef.ref.split('/')), `${looseRef.sha}\n`);
  }
  if (packed) await fs.writeFile(path.join(dir, '.git', 'packed-refs'), packed);
  return dir;
}

test('buildInfo memakai override env ARIA_BUILD_SHA lebih dulu', async () => {
  const dir = await gitFixture({ head: 'ref: refs/heads/main\n', looseRef: { ref: 'refs/heads/main', sha: SHA } });
  try {
    assert.deepEqual(buildInfo({ env: { ARIA_BUILD_SHA: SHA, ARIA_BUILD_BRANCH: 'aria-feature-continuation' }, rootDir: dir }), { sha: SHA, branch: 'aria-feature-continuation', source: 'env' });
    assert.equal(shortSha(SHA), SHA.slice(0, 7));
    assert.equal(shortSha('bukan-sha'), '');
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('buildInfo membaca ref longgar lalu branch dari HEAD', async () => {
  const dir = await gitFixture({ head: 'ref: refs/heads/aria-feature-continuation\n', looseRef: { ref: 'refs/heads/aria-feature-continuation', sha: SHA } });
  try {
    const info = buildInfo({ env: {}, rootDir: dir });
    assert.deepEqual(info, { sha: SHA, branch: 'aria-feature-continuation', source: 'git' });
    assert.match(describeBuild(info), /Build: 0123456 · branch aria-feature-continuation · sumber git/);
  } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('buildInfo memakai packed-refs saat ref longgar tidak ada', async () => {
  const dir = await gitFixture({ head: 'ref: refs/heads/main\n', packed: `# pack-refs with: peeled fully-peeled sorted \n${SHA} refs/heads/main\n` });
  try { assert.deepEqual(buildInfo({ env: {}, rootDir: dir }), { sha: SHA, branch: 'main', source: 'git' }); } finally { await fs.rm(dir, { recursive: true, force: true }); }
});

test('buildInfo menerima HEAD detached dan folder non-git tanpa mengarang SHA', async () => {
  const detached = await gitFixture({ head: `${SHA}\n` });
  const plain = await fs.mkdtemp(path.join(os.tmpdir(), 'aria-nogit-'));
  try {
    assert.deepEqual(buildInfo({ env: {}, rootDir: detached }), { sha: SHA, branch: '', source: 'git' });
    const unknown = buildInfo({ env: {}, rootDir: plain });
    assert.deepEqual(unknown, { sha: '', branch: '', source: 'unknown' });
    assert.match(describeBuild(unknown), /tidak diketahui/);
  } finally { await fs.rm(detached, { recursive: true, force: true }); await fs.rm(plain, { recursive: true, force: true }); }
});
