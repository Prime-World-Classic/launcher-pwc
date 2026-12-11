import { Lang } from './lang.js';
import { NativeAPI } from './nativeApi.js';
import { PWGame } from './pwgame.js';
import { readExeVersion } from './gameExeVersion.js';
import { ClientData } from './clientData/clientData.js';
import { decodeDds } from './clientData/dds.js';
import { parseReplayPreview } from './replayFile.js';

const OUTPUT_LIMIT = 128 * 1024 * 1024;
const TIMEOUT_MS = 10 * 60 * 1000;
const TOOL_NAME = 'PW_ReplayPreview.exe';

export async function loadReplayArt(preview) {
  if (!ClientData.fs) await ClientData.init();
  const cache = new Map();
  const image = (file) => {
    if (!file || !ClientData.fs) return null;
    if (!cache.has(file)) {
      cache.set(file, ClientData.fs.read(file).then((bytes) => {
        if (!bytes) return null;
        const { width, height, data } = decodeDds(bytes);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0);
        return canvas;
      }).catch((error) => {
        console.warn('replay minimap texture:', file, error);
        return null;
      }));
    }
    return cache.get(file);
  };
  const [map, ...icons] = await Promise.all([image(preview.map), ...preview.heroes.map((hero) => image(hero.icon))]);
  return { map, icons };
}

export async function previewToolMatches(version) {
  if (!version) return false;
  const tool = NativeAPI.path.join(PWGame.WORKING_DIR_PATH, TOOL_NAME);
  return (await readExeVersion(NativeAPI.fileSystem, tool, true)) === version;
}

function runPreview(tool, cwd, args, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const child = NativeAPI.childProcess.spawn(tool, args, { cwd, windowsHide: true, stdio: 'ignore' });
    const stop = () => child.kill();
    const timer = setTimeout(stop, TIMEOUT_MS);
    let spawnError;
    NativeAPI.trackChildBeforeReload(child);
    signal.addEventListener('abort', stop, { once: true });
    window.addEventListener('beforeunload', stop, { once: true });
    child.once('error', (error) => { spawnError = error; });
    child.once('close', (code) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      window.removeEventListener('beforeunload', stop);
      if (signal.aborted) reject(signal.reason);
      else if (spawnError) reject(spawnError);
      else if (code === 0) resolve();
      else reject(new Error('Replay preview exited with code ' + code));
    });
  });
}

export async function loadReplayPreview(file, signal) {
  return PWGame.withLocalReplay(file, async (version) => {
    const fs = NativeAPI.fileSystem.promises;
    const path = NativeAPI.path;
    if (!(await previewToolMatches(version))) throw new Error(Lang.text('bsReplayNoPreview'));
    signal.throwIfAborted();
    const cwd = path.resolve(PWGame.WORKING_DIR_PATH);
    const dir = await fs.mkdtemp(path.join(NativeAPI.os.tmpdir(), 'pwc-replay-'));
    const frames = path.join(dir, 'frames.bin');
    try {
      await runPreview(path.join(cwd, TOOL_NAME), cwd, [file, frames], signal);
      const stat = await fs.stat(frames);
      if (stat.size > OUTPUT_LIMIT) throw new Error('Replay preview output exceeds its size limit');
      return parseReplayPreview(await fs.readFile(frames));
    } catch (error) {
      if (signal.aborted) throw error;
      console.warn('replay preview:', error);
      throw new Error(Lang.text('bsReplayPreviewFailed'));
    } finally {
      await fs.unlink(frames).catch(() => {});
      await fs.rmdir(dir).catch(() => {});
    }
  });
}
