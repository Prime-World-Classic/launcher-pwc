import { parseReplayVersion } from './replayFile.js';

const MAX_REPLAY_BYTES = 64 * 1024 * 1024;
const PACKED_WORLD_COMMAND = 0x1474b2c0;
const MOVE = 0x2c59c380;
const COMBAT_MOVE = 0x2c5b9cc0;
const STOP = 0x2c5b9481;
const HOLD = 0x2c6bbb40;

export class ReplayFormatError extends Error {
  constructor(code = 'damaged') {
    super('Replay: ' + code);
    this.code = code;
  }
}

function check(condition) {
  if (!condition) throw new ReplayFormatError();
}

class ReplayReader {
  constructor(data) {
    this.data = data;
    this.offset = 0;
  }

  skip(bytes) {
    const start = this.offset;
    check(bytes >= 0 && bytes <= this.data.length - start);
    this.offset += bytes;
    return start;
  }

  int() { return this.data.readInt32LE(this.skip(4)); }
  ushort() { return this.data.readUInt16LE(this.skip(2)); }

  count(limit = 16384) {
    const value = this.int();
    check(value >= 0 && value <= limit);
    return value;
  }

  text(encoding = 'utf8') {
    const size = this.count() * (encoding === 'utf16le' ? 2 : 1);
    return this.data.toString(encoding, this.skip(size), this.offset);
  }

  skipText(utf16 = false) {
    this.skip(this.count() * (utf16 ? 2 : 1));
  }

  skipArray(itemSize) {
    this.skip(this.count() * itemSize);
  }
}

// Core/GameTypes.h: PlayerInfo contains unframed containers in ChunklessSaver order.
// Only skip fields here: neither the talent build nor the account data is needed by the timeline.
function skipPlayerInfo(reader) {
  reader.skip(8); // auid
  reader.skipArray(17); // PlayerTalentSet: uint key, three ints and a bool
  reader.skipArray(4); // inventory
  reader.skipArray(4); // friends
  reader.skip(18 * 4); // heroId through heroRating

  reader.skip(4); // TalentRollData::generationIndex
  const rollCount = reader.count();
  reader.count(); // hash_map bucket count, followed by the keys, then values
  for (let i = 0; i < rollCount; i++) reader.skipText();
  for (let i = 0; i < rollCount; i++) {
    reader.skip(8); // version and dbVersion
    reader.skipArray(8); // default rolls
    reader.skipArray(8); // premium rolls
  }

  reader.skip(9); // dropRate, hasPremium, basket
  reader.skipText(); // heroSkin
  reader.skipText(); // locale
  reader.skip(25); // fwod and fixed GuildData fields
  reader.skipText(); // guild icon_url
  reader.skip(1); // guidWarEventPass
  reader.skipText(); // goldLampRollContainer
  reader.skip(22); // customGame through complaintsMax
  const complaints = reader.count();
  for (let i = 0; i < complaints; i++) {
    reader.skip(4); // complaint key
    reader.skipText();
  }
  reader.skip(1); // chatMuted
  reader.skipText(); // flagId
  reader.skipText(); // flagCustomPicture
  reader.skipText(true); // flagCustomTooltip
  reader.skip(1); // hasFullLibrary
  reader.skipArray(12); // hBuffs: int key and two floats
  const buffs = reader.count();
  for (let i = 0; i < buffs; i++) reader.skipText();
  reader.skip(9); // isAnimatedAvatar, leagueIndex, ownLeaguePlace
  reader.skipArray(4); // leaguePlaces
  reader.skip(12); // ratingAccCurrent, ratingAccVictory, ratingAccLoss
  reader.skipArray(4); // profileStats
}

function readHeader(reader) {
  reader.skip(20); // marker, version and recording client's ID
  const heroes = Array.from({ length: reader.count(32) }, () => {
    // SGameMember = SUserInfo + SPlayerGameContext (LobbyPvx/CommonTypes.h).
    const userId = reader.int();
    reader.skip(4); // sex
    const player = reader.text('utf16le').trim();
    const playerType = reader.int();
    const team = reader.int();
    const hero = reader.text();
    reader.skipText(); // botSkin
    const originalTeam = reader.int();
    check(playerType >= 0 && playerType <= 2 && [-1, 0, 1].includes(team) && [-1, 0, 1].includes(originalTeam));
    return { clientId: playerType === 1 && userId >= 0 ? userId : null, player, hero, team, originalTeam, bot: playerType === 2 };
  });

  reader.skip(4); // SGameParameters::gameType
  const name = reader.text('utf16le').trim();
  const mapId = reader.text();
  check(mapId.length > 0);
  reader.skip(18); // slotsCount through customGame
  const guildTeams = reader.count(32);
  for (let i = 0; i < guildTeams; i++) {
    reader.skip(4); // guild team key
    reader.skipArray(8); // guild IDs
  }
  reader.skip(4); // sessiontype
  const stepMs = reader.int();
  check(stepMs > 0 && stepMs <= 60000);

  // NCore::ClientSettings followed by the vector<Peered::ClientInfo>.
  reader.skip(11); // minigameEnabled, logicParam1 and six booleans
  reader.skipText(); // shareUrl
  reader.skip(5); // aiForLeaversEnabled, aiForLeaversThreshold
  const clients = reader.count(32);
  for (let i = 0; i < clients; i++) {
    reader.skip(4); // clientId
    skipPlayerInfo(reader);
  }
  return { heroes, name, mapId, stepMs };
}

// Core/GameCommand.h, Core/CommandSerializer.cpp and PF_GameLogic/HeroActions.cpp.
// The client ID identifies the sender. The serialized object ID has no roster mapping in the file.
function readOrder(reader, size, step, ordersByClient) {
  const data = reader.data;
  const start = reader.skip(size);
  check(size >= 4);
  if (data.readUInt32LE(start) !== PACKED_WORLD_COMMAND) return;
  check(size >= 20 && data.readInt32LE(start + 12) === size - 16);
  const command = data.readUInt32LE(start + 16);
  const clientOrders = ordersByClient.get(data.readInt32LE(start + 4));
  if (command === MOVE || command === COMBAT_MOVE) {
    check(size === (command === MOVE ? 33 : 32));
    const x = data.readFloatLE(start + 24);
    const y = data.readFloatLE(start + 28);
    check(Number.isFinite(x) && Number.isFinite(y));
    if (clientOrders) clientOrders.push({ step, kind: command === MOVE ? 'move' : 'combatMove', objectId: data.readInt32LE(start + 20), x, y });
  } else if (command === STOP || command === HOLD) {
    check(size === 24);
    if (clientOrders) clientOrders.push({ step, kind: command === STOP ? 'stop' : 'hold', objectId: data.readInt32LE(start + 20) });
  }
}

export function lastOrderAt(orders, step) {
  let low = 0;
  let high = orders.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (orders[middle].step <= step) low = middle + 1;
    else high = middle;
  }
  return orders[low - 1] ?? null;
}

// В PWRP есть путь карты, но нет номера очереди ММ. На карте дуэли также идут тренировки.
export function replayModeKey({ mapId, heroes }) {
  const map = mapId.split('|')[0].toLowerCase();
  if (map.includes('/tutorial/')) return 'bsReplayTutorial';
  if (map.includes('/tournament/')) return 'spectateModeTournament';
  if (map.includes('/coliseum/')) return 'gm8';
  if (/\|bots=/i.test(mapId) || map.includes('/treningbots/')) return 'gm7';
  if (map.includes('/trening/')) {
    const people = heroes.filter(h => !h.bot);
    if (people.length <= 1) return 'gm7';
    return people.length === 2 && people[0].team !== people[1].team ? 'gm6' : 'gm1';
  }
  if (map.includes('/duel/')) return 'gm6';
  if (map.includes('/myth/')) return 'gm5';
  if (/\/(aram|aram_snow)\//.test(map)) return 'gm4';
  if (map.includes('/cte/')) return 'gm3';
  if (/\/(midonly|defense)\//.test(map)) return 'gm2';
  if (/\/(moba|pfmap)\//.test(map)) return 'gm1';
  return null;
}

export function parseReplayPreview(data, expectedVersion, summaryOnly = false) {
  const version = parseReplayVersion(data);
  if (!version) {
    if (data.length >= 8 && data.toString('ascii', 0, 4) === 'REPL') throw new ReplayFormatError('version');
    throw new ReplayFormatError();
  }
  if (version !== expectedVersion) throw new ReplayFormatError('version');

  const reader = new ReplayReader(data);
  const { heroes, name, mapId, stepMs } = readHeader(reader);
  const orders = heroes.map(() => []);
  const ordersByClient = new Map();
  heroes.forEach(({ clientId }, index) => {
    if (clientId === null) return;
    check(!ordersByClient.has(clientId));
    ordersByClient.set(clientId, orders[index]);
  });

  // NewReplay.cpp: an initial step, sparse step records, and a finish record on normal completion.
  // An early exit can leave a recording that ends exactly at a complete command/status record.
  const firstStep = reader.int();
  check(firstStep >= 0);
  let lastStep = firstStep;
  let finished = false;
  while (reader.offset < data.length) {
    const step = reader.int();
    const commands = reader.ushort();
    const statuses = reader.ushort();
    check(step >= lastStep && step - firstStep <= 1000000);
    lastStep = step;
    for (let i = 0; i < commands; i++) {
      const size = reader.ushort();
      if (summaryOnly) reader.skip(size);
      else readOrder(reader, size, step - firstStep, ordersByClient);
    }
    for (let i = 0; i < statuses; i++) {
      check(reader.ushort() === 12); // Peered::BriefClientInfo
      reader.skip(12);
    }
    if (commands === 0 && statuses === 0) {
      check(reader.offset === data.length);
      finished = true;
    }
  }
  check(lastStep > firstStep);

  return { name, mapId, heroes, stepMs, stepCount: lastStep - firstStep + 1, orders, finished };
}

export async function readReplayPreview(fs, path, version, signal, summaryOnly = false) {
  signal.throwIfAborted();
  const file = await fs.promises.open(path, 'r');
  try {
    const stat = await file.stat();
    check(stat.isFile() && stat.size <= (summaryOnly ? 256 * 1024 * 1024 : MAX_REPLAY_BYTES));
    const bytes = Buffer.allocUnsafe(stat.size);
    let offset = 0;
    while (offset < bytes.length) {
      signal.throwIfAborted();
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset);
      check(bytesRead > 0);
      offset += bytesRead;
    }
    signal.throwIfAborted();
    return parseReplayPreview(bytes, version, summaryOnly);
  } finally {
    await file.close();
  }
}
