import { randomBytes } from 'node:crypto';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { adminPasswordFile, authFile, hashPassword, validPassword, writeAuthFile } from './auth-store.js';

async function initialize() {
  try {
    await access(authFile);
    throw new Error('认证已初始化，请在管理后台修改访问口令。');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  if (process.stdin.isTTY) throw new Error('请按 README 中的方式通过标准输入提供初始访问口令。');
  process.stdin.setEncoding('utf8');
  let password = '';
  for await (const chunk of process.stdin) {
    password += chunk;
    if (Buffer.byteLength(password) > 258) throw new Error('访问口令过长。');
  }
  password = password.replace(/\r?\n$/, '');
  if (!validPassword(password)) throw new Error('访问口令至少需要 8 个字符，最多 256 字节。');

  await mkdir(dirname(authFile), { recursive: true, mode: 0o700 });
  let administrator = randomBytes(24).toString('base64url');
  try {
    await writeFile(adminPasswordFile, administrator + '\n', { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    administrator = (await readFile(adminPasswordFile, 'utf8')).trimEnd();
    if (!validPassword(administrator)) throw new Error('现有的管理员凭据文件无效。');
  }
  if (password === administrator) throw new Error('访问口令和管理员密码必须不同。');
  const [accessPassword, adminPassword] = await Promise.all([hashPassword(password), hashPassword(administrator)]);
  await writeAuthFile(authFile, { access: accessPassword, admin: adminPassword }, { initialize: true });
  console.log('认证已初始化。管理员密码已写入 ' + adminPasswordFile);
}

initialize().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
