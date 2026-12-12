// ReplayWriter::WriteVersion writes the PWRP marker and Login::ClientVersion
// in ChunklessSaver order. ReplayStorage2 compares all four fields.
export function parseReplayVersion(header) {
  if (header.length < 16 || header.toString('ascii', 0, 4) !== 'PWRP') return null;
  const fields = [header.readUInt16LE(4), header.readUInt16LE(6), header.readUInt32LE(8), header.readUInt32LE(12)];
  return fields.some(Boolean) ? fields.join('.') : null;
}

export async function inspectReplay(fs, path) {
  const file = await fs.promises.open(path, 'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile()) return null;

    // After the version come the client ID, lobby data, game-server data and
    // the initial simulation step. A header alone is never playable.
    const header = Buffer.alloc(24);
    const { bytesRead } = await file.read(header, 0, header.length, 0);
    const prefix = header.subarray(0, bytesRead);
    // The old ReplayBufferManager format is incompatible with ReplayStorage2.
    if (bytesRead >= 8 && prefix.toString('ascii', 0, 4) === 'REPL') {
      const productLength = prefix.readUInt32LE(4);
      return { version: null, mtimeMs: stat.mtimeMs, damaged: !productLength || productLength >= stat.size - 8 };
    }
    const version = parseReplayVersion(prefix);
    const lineup = bytesRead === header.length ? header.readInt32LE(20) : 0;
    const damaged = !version || bytesRead < header.length || lineup < 0 || stat.size <= header.length + lineup * 32;
    return { version, mtimeMs: stat.mtimeMs, damaged };
  } finally {
    await file.close();
  }
}
