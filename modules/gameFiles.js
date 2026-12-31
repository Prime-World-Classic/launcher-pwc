// Целостность файлов игры: чтение списка файлов и сверка с ним. Без состояния и без интерфейса —
// когда проверять и как чинить, решает gameFilesCheck.js.
//
// Эталон — git-хэши файлов (sha1 от «blob <размер>\0» + содержимое):
//  - есть апдейтер: ../Game/.git/index, то есть ровно то, что он положил на диск;
//  - Steam: ../Game/pw_files.json {rev, files: [[путь, sha1, размер], …]} — кладётся рядом с игрой при
//    подготовке сборки (tools/make_game_manifest.mjs);
//  - нет ни того, ни другого — CRC записей внутри самих pile.
import { PileFs, PILE_COMPRESSED } from './clientData/pileFs.js';

export const MANIFEST_FILE = 'pw_files.json';
const CHUNK = 4 * 1024 * 1024;
// Текстовые файлы у части игроков лежат с CRLF (core.autocrlf), а хэш в git — от LF
const TEXT_MAX = 1024 * 1024;

export class CheckAborted extends Error {}

// Файлы индекса git версий 2 и 3: [{path, sha, size}]; null — формат незнаком
export function parseGitIndex(buffer) {
  if (!buffer || buffer.length < 32 || buffer.toString('latin1', 0, 4) !== 'DIRC') return null;
  const version = buffer.readUInt32BE(4);
  if (version !== 2 && version !== 3) return null;
  const count = buffer.readUInt32BE(8);
  const files = [];
  let at = 12;
  for (let i = 0; i < count; i++) {
    if (at + 62 > buffer.length) return null;
    const flags = buffer.readUInt16BE(at + 60);
    const nameAt = at + 62 + (version === 3 && flags & 0x4000 ? 2 : 0);
    const end = buffer.indexOf(0, nameAt);
    if (end < 0) return null;
    files.push({
      path: buffer.toString('utf8', nameAt, end),
      sha: buffer.toString('hex', at + 40, at + 60),
      size: buffer.readUInt32BE(at + 36),
    });
    at += Math.ceil((end - at + 1) / 8) * 8; // запись дополняется нулями (1–8) до кратного 8
  }
  return files;
}

// Список из pw_files.json: {rev, files}; null — файл не наш
export function parseManifest(text) {
  try {
    const data = JSON.parse(text);
    if (!/^[0-9a-f]{40}$/.test(data.rev) || !Array.isArray(data.files)) return null;
    const files = data.files.map(([path, sha, size]) => ({ path, sha, size }));
    return files.length && files.every((f) => isSafePath(f.path) && /^[0-9a-f]{40}$/.test(f.sha)) ? { rev: data.rev, files } : null;
  } catch {
    return null;
  }
}

export function isSafePath(path) {
  return typeof path === 'string' && /^(Packs|Bin|Data)\//.test(path) && !/(^|\/)\.\.?(\/|$)|[\\:]/.test(path);
}

// Архивы, о порче которых игра написала в свой лог
export function corruptedPiles(text) {
  const names = new Set();
  for (const m of String(text).matchAll(/Pile file '([^\r\n]+?)' corrupted: check '/g)) {
    const name = m[1].split(/[\\/]/).pop();
    if (/^[\w.-]+\.pile$/i.test(name)) names.add(name);
  }
  return [...names];
}

// Прямые ссылки на файл в зеркалах: сначала по коммиту, потом с ветки (коммит могли свернуть).
// Содержимое всё равно сверяется с хэшем.
export function mirrorUrls(rev, branch, path) {
  const file = path.split('/').map(encodeURIComponent).join('/');
  const gitlab = 'https://gitlab.com/prime-world-classic/game-pwc/-/raw';
  const github = 'https://raw.githubusercontent.com/Prime-World-Classic/game-pwc';
  const gitverse = 'https://gitverse.ru/api/repos/prime_world_classic/game-pwc/raw';
  return [
    `${gitlab}/${rev}/${file}`,
    `${github}/${rev}/${file}`,
    `${gitverse}/commit/${rev}/${file}`,
    `${gitlab}/${branch}/${file}`,
    `${github}/${branch}/${file}`,
    `${gitverse}/branch/${branch}/${file}`,
  ];
}

// ctx: {fs, crypto, zlib, path, aborted?(), pause?(), onBytes?(n)}
async function step(ctx, bytes) {
  ctx.onBytes?.(bytes);
  if (ctx.pause) await ctx.pause();
  if (ctx.aborted?.()) throw new CheckAborted();
}

export async function blobSha(ctx, file) {
  const handle = await ctx.fs.promises.open(file, 'r');
  try {
    const { size } = await handle.stat();
    const hash = ctx.crypto.createHash('sha1').update(`blob ${size}\0`);
    const buffer = Buffer.allocUnsafe(Math.min(CHUNK, Math.max(size, 1)));
    for (let at = 0; at < size; ) {
      const { bytesRead } = await handle.read(buffer, 0, Math.min(buffer.length, size - at), at);
      if (!bytesRead) break;
      hash.update(buffer.subarray(0, bytesRead));
      at += bytesRead;
      await step(ctx, bytesRead);
    }
    return hash.digest('hex');
  } finally {
    await handle.close();
  }
}

// 'ok' | 'missing' | 'bad' | 'unreadable'
export async function checkFile(ctx, file, sha) {
  try {
    if ((await blobSha(ctx, file)) === sha) return 'ok';
    const { size } = await ctx.fs.promises.stat(file);
    if (size <= TEXT_MAX) {
      const data = await ctx.fs.promises.readFile(file);
      if (!data.includes(0)) {
        const lf = Buffer.from(data.toString('latin1').replace(/\r\n/g, '\n'), 'latin1');
        if (ctx.crypto.createHash('sha1').update(`blob ${lf.length}\0`).update(lf).digest('hex') === sha) return 'ok';
      }
    }
    return 'bad';
  } catch (error) {
    if (error instanceof CheckAborted) throw error;
    if (error?.code === 'ENOENT') return 'missing';
    // EIO и подобное — диск не отдаёт данные, файл испорчен; занятый файл — не порча
    return error?.code === 'EIO' ? 'bad' : 'unreadable';
  }
}

let crcTable = null;
export function crc32(data) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
      crcTable[n] = c;
    }
  }
  let crc = ~0;
  for (let i = 0; i < data.length; i++) crc = crcTable[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return ~crc >>> 0;
}

// Сверка pile с его же CRC — то же, что делает игра при чтении
export async function checkPile(ctx, file) {
  const { fs, zlib, path } = ctx;
  const piles = new PileFs({ fs, zlib, path, dir: path.dirname(file) });
  let handle;
  try {
    const { entries } = await piles.readIndex(file);
    handle = await fs.promises.open(file, 'r');
    for (const entry of entries) {
      let data = await piles.readRange(handle, entry.offset, entry.size);
      if (entry.flags & PILE_COMPRESSED) {
        data = await new Promise((resolve, reject) => zlib.inflate(data, (error, out) => (error ? reject(error) : resolve(out))));
      }
      if (data.length !== entry.sourceSize || (zlib.crc32 ? zlib.crc32(data) : crc32(data)) !== entry.crc) return 'bad';
      await step(ctx, entry.size);
    }
    return 'ok';
  } catch (error) {
    if (error instanceof CheckAborted) throw error;
    if (error?.code === 'ENOENT') return 'missing';
    return ['EBUSY', 'EPERM', 'EACCES'].includes(error?.code) ? 'unreadable' : 'bad';
  } finally {
    await handle?.close();
  }
}
