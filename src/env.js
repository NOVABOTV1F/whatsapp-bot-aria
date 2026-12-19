import fs from 'node:fs';
import dotenv from 'dotenv';

const INVISIBLE_PREFIX = /^[\t ]*[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]+(?=[\t ]*(?:export[\t ]+)?[A-Za-z_][A-Za-z0-9_.-]*[\t ]*=)/gm;

export function normalizeEnvText(source) {
  return String(source).replace(INVISIBLE_PREFIX, '');
}

export function loadEnvFile({ path = '.env', encoding = 'utf8', target = process.env, override = false } = {}) {
  let source;
  try {
    source = fs.readFileSync(path, encoding);
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    throw error;
  }
  const values = dotenv.parse(normalizeEnvText(source));
  const loaded = [];
  for (const [key, value] of Object.entries(values)) {
    if (override || target[key] === undefined || String(target[key]).trim() === '') {
      target[key] = value;
      loaded.push(key);
    }
  }
  return loaded;
}

const override = /^(?:1|true)$/i.test(String(process.env.DOTENV_CONFIG_OVERRIDE || process.env.dotenv_config_override || ''));
loadEnvFile({
  path: process.env.DOTENV_CONFIG_PATH || process.env.dotenv_config_path || '.env',
  encoding: process.env.DOTENV_CONFIG_ENCODING || process.env.dotenv_config_encoding || 'utf8',
  override,
});
