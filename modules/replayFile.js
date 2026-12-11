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

export function parseReplayPreview(data) {
  const require = (condition) => {
    if (!condition) throw new Error('Invalid replay preview data');
  };
  require(data.length >= 40 && data.toString('ascii', 0, 4) === 'PWPV' && data.readUInt32LE(4) === 2);

  const stepMs = data.readInt32LE(8);
  const width = data.readFloatLE(12);
  const height = data.readFloatLE(16);
  const count = data.readUInt32LE(20);
  const levels = data.readUInt32LE(24);
  const slots = data.readUInt32LE(28);
  require(stepMs > 0 && Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0);
  require(count > 0 && count <= 32 && levels > 0 && levels <= 16 && slots > 0 && slots <= 16);

  const end = data.length - 8;
  require(data.toString('ascii', end, end + 4) === 'END!');
  const frameCount = data.readUInt32LE(end + 4);
  let offset = 32;
  const readText = () => {
    require(offset + 4 <= end);
    const length = data.readUInt32LE(offset);
    offset += 4;
    require(length <= end - offset);
    const value = data.toString('utf8', offset, offset + length);
    offset += length;
    return value;
  };

  const map = readText();
  require(offset + 24 <= end);
  const corners = Array.from({ length: 6 }, (_, i) => data.readFloatLE(offset + i * 4));
  require(corners.every(Number.isFinite));
  offset += 24;
  const heroes = Array.from({ length: count }, () => {
    require(offset + 4 <= end);
    const team = data.readInt32LE(offset);
    offset += 4;
    const player = readText();
    const hero = readText();
    const icon = readText();
    return { team, player, hero, icon };
  });
  const heroBytes = 16 + levels * slots * 4;
  const frameBytes = 4 + count * heroBytes;
  require(frameCount > 1 && end === offset + frameCount * frameBytes);
  const firstStep = data.readInt32LE(offset);
  let lastStep = firstStep;
  for (let frame = 1; frame < frameCount; frame++) {
    const step = data.readInt32LE(offset + frame * frameBytes);
    require(step > lastStep);
    lastStep = step;
  }

  return {
    width, height, map, corners, heroes, slots, frameCount,
    duration: (lastStep - firstStep) * stepMs,
    forEachHeroPosition(visit) {
      for (let frame = offset; frame < end; frame += frameBytes) {
        for (let pos = frame + 4; pos < frame + frameBytes; pos += heroBytes) {
          if (!(data.readUInt32LE(pos) & 1)) continue;
          const x = data.readFloatLE(pos + 4);
          const y = data.readFloatLE(pos + 8);
          if (Number.isFinite(x) && Number.isFinite(y)) visit(x, y);
        }
      }
    },
    frame(index) {
      require(Number.isInteger(index) && index >= 0 && index < frameCount);
      const frame = offset + index * frameBytes;
      return {
        ms: (data.readInt32LE(frame) - firstStep) * stepMs,
        heroes: heroes.map((hero, i) => {
          const pos = frame + 4 + i * heroBytes;
          const flags = data.readUInt32LE(pos);
          if (!(flags & 1)) return null;
          const x = data.readFloatLE(pos + 4);
          const y = data.readFloatLE(pos + 8);
          const respawn = data.readFloatLE(pos + 12);
          return {
            alive: (flags & 2) !== 0,
            x, y,
            respawn: Number.isFinite(respawn) && respawn >= 0 ? respawn : null,
            cooldowns: Array.from({ length: levels * slots }, (_, i) => {
              const cooldown = data.readFloatLE(pos + 16 + i * 4);
              return Number.isFinite(cooldown) && cooldown >= 0 ? cooldown : null;
            }),
          };
        }),
      };
    },
  };
}
