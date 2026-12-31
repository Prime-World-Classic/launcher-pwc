import { Lang } from './lang.js';
import { ClientData } from './clientData/clientData.js';
import { decodeDds } from './clientData/dds.js';
import { child, dbidToKey, textAt } from './clientData/xdb.js';

const HERO_ID = /^[a-z0-9_]+$/i;

export function replayRoster(preview) {
  const players = preview.heroes;
  const training = /\|bots=([^|]*)$/i.exec(preview.mapId);
  if (!training || !players.length) return players;
  const [allies, enemies, side] = training[1].split('-');
  const team = side === '1' ? 0 : side === '2' ? 1 : players[0].team;
  if (enemies === undefined || (team !== 0 && team !== 1)) return players;
  // The training lineup is stored in the map ID (MapCollection/PFAdvMap).
  // These entries have no issuing client ID, so they never inherit player orders.
  const bots = [allies, enemies].flatMap((list, i) => list.split('.').filter((id) => HERO_ID.test(id)).map((hero) => {
    const faction = i === 0 ? team : 1 - team;
    return { hero, team: faction, originalTeam: faction, bot: true };
  }));
  return [...players, ...bots.slice(0, 32 - players.length)];
}

async function texture(field) {
  const resource = await ClientData.resolve(field);
  const file = textAt(resource, 'textureFileName');
  if (!file) return null;
  const bytes = await ClientData.fs.read(file);
  if (!bytes) return null;
  const { width, height, data } = decodeDds(bytes);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d').putImageData(new ImageData(data, width, height), 0, 0);
  return canvas;
}

async function mapArt(mapId) {
  const dbid = mapId.split('|', 1)[0];
  if (!/^\/?maps\/[\w./-]+\.xdb$/i.test(dbid) || dbid.split('/').includes('..')) return null;
  const description = await ClientData.inherit(await ClientData.xdb(dbidToKey(dbid)));
  const map = await ClientData.resolve(child(description, 'map'));
  const [terrain, minimap] = await Promise.all([
    ClientData.resolve(child(map, 'terrain')),
    ClientData.resolve(child(map, 'minimapImages')),
  ]);
  if (!terrain) return null;
  // Terrain::GridConstants uses 10 world units per patch, DBTerrain defaults to 32 patches.
  const width = 10 * Number(textAt(terrain, 'elemXCount', '32'));
  const height = 10 * Number(textAt(terrain, 'elemYCount', '32'));
  if (!(width > 0 && height > 0 && Number.isFinite(width) && Number.isFinite(height))) return null;
  return { width, height, map: await optional(() => texture(child(minimap, 'neutralMap'))) };
}

async function heroArt({ hero, originalTeam, team }) {
  if (!HERO_ID.test(hero)) return null;
  const directKey = 'Heroes/' + hero + '/_.HROB.xdb';
  let root = await ClientData.xdb(ClientData.heroIndex.get(hero) || directKey);
  const matches = (node) => textAt(node, 'id') === hero || textAt(node, 'persistentId') === hero;
  if (!matches(root)) {
    await ClientData.init();
    const key = ClientData.heroIndex.get(hero);
    root = key ? await ClientData.xdb(key) : null;
  }
  if (!matches(root)) return null;
  root = await ClientData.inherit(root);
  const side = (originalTeam === 0 || originalTeam === 1 ? originalTeam : team) === 1 ? 'B' : 'A';
  const [name, icon] = await Promise.all([
    ClientData.textref(child(root, 'heroName' + side)?.attrs?.textref, Lang.target),
    optional(() => texture(child(root, 'minimapIcon' + side) ?? child(root, 'image'))),
  ]);
  return { name: name.trim(), icon };
}

async function optional(load) {
  try {
    return await load();
  } catch (error) {
    console.warn('Replay preview assets:', error);
    return null;
  }
}

export async function loadReplayArt(preview, heroes, setMap, setHero) {
  if (!(await ClientData.ensureFileSystem())) return;
  await Promise.all([
    optional(() => mapArt(preview.mapId)).then(setMap),
    ...heroes.map((hero, index) => optional(() => heroArt(hero)).then((art) => setHero({ index, art }))),
  ]);
}
