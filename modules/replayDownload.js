import { App } from './app.js';
import { NativeAPI } from './nativeApi.js';
import { ReplayUpload } from './replayUpload.js';
import { parseReplayVersion } from './replayFile.js';

function unpack(archive, rawSize) {
  return new Promise((resolve, reject) => {
    const exe = NativeAPI.path.join(process.cwd(), ReplayUpload.XZ_PATH);
    const child = NativeAPI.childProcess.execFile(exe, ['-dc', '--format=xz', '--memlimit-decompress=300MiB'], {
      encoding: 'buffer', maxBuffer: rawSize, windowsHide: true, timeout: 60000,
    }, (error, raw) => {
      if (error || raw.length !== rawSize || !parseReplayVersion(raw)) reject(error || new Error('Invalid PWRP'));
      else resolve(raw);
    });
    NativeAPI.trackChildBeforeReload(child);
    child.stdin.on('error', reject);
    child.stdin.end(archive);
  });
}

export function archiveDir() {
  const root = ReplayUpload.replaysDir();
  return root ? NativeAPI.path.join(root, 'Archive') : '';
}

export async function downloadReplay(key) {
  const dir = archiveDir();
  if (!dir) throw new Error('No replay directory');
  const chunks = [];
  let offset = 0;
  let part;
  do {
    part = await App.api.request('replay', 'download', { key, offset });
    if (!part?.data || !(part.size <= 16 * 1024 ** 2 && part.rawSize <= 256 * 1024 ** 2)) throw new Error('Replay unavailable');
    const chunk = Buffer.from(part.data, 'base64');
    if (!chunk.length || offset + chunk.length > part.size) throw new Error('Invalid replay part');
    offset += chunk.length;
    chunks.push(chunk);
  } while (offset < part.size);
  const archive = Buffer.concat(chunks);
  const hash = NativeAPI.crypto.createHash('sha256').update(archive).digest('hex');
  if (hash !== part.sha256) throw new Error('Replay changed');
  const raw = await unpack(archive, part.rawSize);
  const fs = NativeAPI.fileSystem.promises;
  await fs.mkdir(dir, { recursive: true });
  const title = /^([\w.-]{1,140})\.pwrp\.xz$/.exec(part.name)?.[1] || 'Archive';
  const file = NativeAPI.path.join(dir, title + '-' + hash.slice(0, 12) + '.pwrp');
  try {
    await fs.writeFile(file, raw, { flag: 'wx' });
  } catch (error) {
    if (error.code !== 'EEXIST' || !(await fs.readFile(file)).equals(raw)) throw error;
  }
  return { file, version: parseReplayVersion(raw) };
}
