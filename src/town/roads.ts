// Distances along the roads, by breadth-first search.
//
// One search gives the distance from every road tile to one destination, and is kept. Pass the
// fixed place (a shop, a building) as `to` and the moving one as `from`, so that searches are shared.
//
// The searches live here, never in the town: the game state is cloned and saved. They are dropped
// with their town object, and redone when its districts array is replaced or changes length.
// Districts already in a town must not be edited.
//
// Unreachable means that a tile is not a road, or that no road joins the two: the distance is then
// Infinity, which JSON cannot hold, and the path is null.
import type { District, Tile, TownMap } from '../contracts/types.ts';

interface Network {
  /** The districts array it was built from, and its length then. */
  districts: District[];
  districtCount: number;
  /** Road tiles; a tile's position here is its node number. */
  tiles: Tile[];
  nodes: Map<number, number>;
  neighbours: number[][];
  /** Per destination node, the steps to it from every node, or -1. */
  fields: Map<number, Int32Array>;
}

const networks = new WeakMap<TownMap, Network>();

/** One number per tile, unique while x stays within 16 signed bits. */
const keyOf = (x: number, y: number): number => y * 0x10000 + x;

function networkOf(town: TownMap): Network {
  const cached = networks.get(town);
  if (cached?.districts === town.districts && cached.districtCount === town.districts.length) return cached;

  const tiles = town.districts.flatMap((district) => district.roads);
  const nodes = new Map(tiles.map((tile, node) => [keyOf(tile.x, tile.y), node]));
  const neighbours = tiles.map(({ x, y }) =>
    [keyOf(x, y - 1), keyOf(x - 1, y), keyOf(x + 1, y), keyOf(x, y + 1)]
      .map((key) => nodes.get(key))
      .filter((node) => node !== undefined));
  const { districts } = town;
  const network = { districts, districtCount: districts.length, tiles, nodes, neighbours, fields: new Map() };
  networks.set(town, network);
  return network;
}

function fieldTo(network: Network, destination: number): Int32Array {
  const cached = network.fields.get(destination);
  if (cached) return cached;

  const field = new Int32Array(network.tiles.length).fill(-1);
  field[destination] = 0;
  const queue = [destination];
  // The queue grows while it is read, which `for...of` follows.
  for (const node of queue) {
    for (const next of network.neighbours[node]!) {
      if (field[next] !== -1) continue;
      field[next] = field[node]! + 1;
      queue.push(next);
    }
  }
  network.fields.set(destination, field);
  return field;
}

/** The start node and the field towards `to`, or null when unreachable. */
function search(town: TownMap, from: Tile, to: Tile) {
  const network = networkOf(town);
  const start = network.nodes.get(keyOf(from.x, from.y));
  const end = network.nodes.get(keyOf(to.x, to.y));
  if (start === undefined || end === undefined) return null;
  const field = fieldTo(network, end);
  return field[start] === -1 ? null : { network, field, start };
}

/** Road tiles walked from `from` to `to`, or Infinity when unreachable. */
export function roadDistance(town: TownMap, from: Tile, to: Tile): number {
  const found = search(town, from, to);
  return found ? found.field[found.start]! : Infinity;
}

/** The road tiles of a shortest way, both ends included, or null when unreachable. */
export function roadPath(town: TownMap, from: Tile, to: Tile): Tile[] | null {
  const found = search(town, from, to);
  if (!found) return null;
  const { network, field, start } = found;
  let node = start;
  const path = [{ ...network.tiles[node]! }];
  while (field[node]! > 0) {
    node = network.neighbours[node]!.find((next) => field[next] === field[node]! - 1)!;
    path.push({ ...network.tiles[node]! });
  }
  return path;
}
