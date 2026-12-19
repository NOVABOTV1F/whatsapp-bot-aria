import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { loadEnvFile, normalizeEnvText } from './env.js';

test('normalizes invisible direction marks before dotenv variable names', () => {
  const text = '\u200eOPENROUTER_API_KEY=test-key\n\u200fDKEY_API_KEY=another-key\n';
  assert.equal(normalizeEnvText(text), 'OPENROUTER_API_KEY=test-key\nDKEY_API_KEY=another-key\n');
});

test('loads marked .env keys without overriding real process environment', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'aria-env-'));
  const envFile = path.join(dir, '.env');
  const target = { BOT_NAME: 'host-value', OPENROUTER_API_KEY: '   ' };
  try {
    await fs.writeFile(envFile, '\u200eOPENROUTER_API_KEY=local-test-value\n\u200eBOT_NAME=file-value\n');
    const loaded = loadEnvFile({ path: envFile, target });
    assert.deepEqual(loaded, ['OPENROUTER_API_KEY']);
    assert.equal(target.OPENROUTER_API_KEY, 'local-test-value');
    assert.equal(target.BOT_NAME, 'host-value');
    target.DKEY_API_KEY = 'host-key';
    await fs.appendFile(envFile, 'DKEY_API_KEY=file-key\n');
    loadEnvFile({ path: envFile, target });
    assert.equal(target.DKEY_API_KEY, 'host-key');
    loadEnvFile({ path: envFile, target, override: true });
    assert.equal(target.BOT_NAME, 'file-value');
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
