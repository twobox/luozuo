import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { link, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

const deriveKey = promisify(scrypt);
const keySize = 64;

export const authFile = process.env.LUOZUO_AUTH_FILE || join(
  process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'luozuo', 'auth.json',
);
export const adminPasswordFile = join(dirname(authFile), 'admin-password');

export function validPassword(value) {
  return typeof value === 'string' && value.trim().length >= 8 && Buffer.byteLength(value) <= 256;
}

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const key = await deriveKey(password, salt, keySize);
  return { salt, key: key.toString('hex') };
}

export async function verifyPassword(password, { salt, key }) {
  const candidate = await deriveKey(password, salt, keySize);
  return timingSafeEqual(candidate, Buffer.from(key, 'hex'));
}

export async function readAuthFile(file) {
  const data = JSON.parse(await readFile(file, 'utf8'));
  for (const role of ['access', 'admin']) {
    const value = data[role];
    if (typeof value?.salt !== 'string' || !/^[a-f0-9]{32}$/.test(value.salt) ||
        typeof value.key !== 'string' || !/^[a-f0-9]{128}$/.test(value.key)) {
      throw new Error('认证配置不完整，请检查私有配置文件。');
    }
  }
  return data;
}

export async function writeAuthFile(file, data, { initialize = false } = {}) {
  const temporary = file + '.' + randomBytes(12).toString('hex');
  await writeFile(temporary, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  try {
    if (initialize) await link(temporary, file);
    else await rename(temporary, file);
  } finally {
    await unlink(temporary).catch(error => { if (error.code !== 'ENOENT') throw error; });
  }
}
