/**
 * 7.2: after the Halloween season. Every world made from now on has no
 * Halloween content ('none'): even in the season, with an Admin Panel test,
 * or by cheats, no pumpkins grow, no village is dressed, nobody knocks, and
 * the sack and candy are not to be had. Worlds made before keep what they
 * had. Hauntings and Abandoned Villages stay everywhere.
 */
import { describe, it, expect } from 'vitest';
import { makeServer, join, tick, type FakeConn } from '../helpers/testServer';
import type { GameServer } from '../../src/server/GameServer';
import { MemoryStorage } from '../../src/server/storage/Storage';
import type { OverworldGenerator } from '../../src/common/gen/generator';
import { halloweenState, normalizeHalloweenSetting, NEW_WORLD_HALLOWEEN, HALLOWEEN_ENDS_AT } from '../../src/common/halloween/season';
import { SEASONAL_ITEMS, seasonalBlocked } from '../../src/common/halloween/seasonal';
import { SACK_ID, CANDY_ITEM } from '../../src/common/halloween/candy';
import { DIMENSION_PUMPKINS } from '../../src/common/halloween/blocks';
import { HALLOWEEN_OPS } from '../../src/common/game/admin';
import { createLevelData, sanitizeLevelData } from '../../src/server/world/LevelData';
import { itemById, items } from '../../src/common/registry/items';

const BEFORE = HALLOWEEN_ENDS_AT - 60_000;
/** A Trick-or-Treat eligible village (seed "v7-villages", generator 9): see v7-villages.test.ts. */
const SEED = 'v7-villages';
const VILLAGE = { x: 552, z: 1000 };
const num = (id: string): number => itemById.get(id)!.num;

let req = 1;
function admin(server: GameServer, conn: FakeConn, action: Record<string, unknown>): { ok: boolean; text: string } {
  const r = req++;
  server.handle(conn, { t: 'admin', req: r, action } as never);
  tick(server, 1);
  return (conn.received.filter((m) => m.t === 'admin_result' && (m as { req: number }).req === r).pop() ?? { ok: false, text: 'no reply' }) as never;
}

async function loadArea(server: GameServer, x0: number, z0: number, x1: number, z1: number): Promise<void> {
  const dim = server.overworld;
  const all = (): boolean => {
    for (let x = x0 >> 4; x <= x1 >> 4; x++) for (let z = z0 >> 4; z <= z1 >> 4; z++) if (!dim.getChunk(x, z)) return false;
    return true;
  };
  const r = Math.max((x1 - x0) >> 4, (z1 - z0) >> 4) / 2 + 2;
  for (let i = 0; i < 400 && !all(); i++) {
    dim.want(((x0 + x1) >> 1) >> 4, ((z0 + z1) >> 1) >> 4, Math.ceil(r), server.tickNo);
    await new Promise((res) => setTimeout(res, 0));
    dim.processGeneration(5000);
  }
  expect(all()).toBe(true);
}

describe("a world's Halloween setting", () => {
  it('"None" is off whatever the date and whatever a test says; the others are as they were', () => {
    expect(NEW_WORLD_HALLOWEEN).toBe('none');
    for (const tests of [undefined, { content: 'on', date: 'real' }, { content: 'real', date: 'before' }, { content: 'on', date: 'before' }] as const) {
      const s = halloweenState(BEFORE, 'none', tests);
      expect(s).toMatchObject({ active: false, reason: 'none', setting: 'none', content: 'real', date: 'real' });
    }
    expect(halloweenState(BEFORE, 'seasonal').active).toBe(true);
    expect(halloweenState(BEFORE + 120_000, 'always').active).toBe(true);
    expect(halloweenState(BEFORE + 120_000, 'seasonal', { content: 'on', date: 'real' }).active).toBe(true);
    // Saved as it is; worlds from before V7 (no setting) are Seasonal
    for (const v of ['none', 'always', 'seasonal'] as const) expect(normalizeHalloweenSetting(v)).toBe(v);
    expect(normalizeHalloweenSetting(undefined)).toBe('seasonal');
    expect(sanitizeLevelData({ ...createLevelData({ id: 'w', name: 'W', seed: 's', mode: 'survival', difficulty: 'normal', halloween: 'none' }) }, 'w')!.halloween).toBe('none');
  });

  it('the limited-time items are the pumpkins, the sack and the candies (never the costume heads)', () => {
    expect([...SEASONAL_ITEMS].sort()).toEqual([...DIMENSION_PUMPKINS.map((p) => p.id), SACK_ID, ...Object.values(CANDY_ITEM)].sort());
    for (const id of SEASONAL_ITEMS) expect(itemById.has(id), id).toBe(true);
    for (const id of ['skeleton_skull', 'zombie_head', 'creeper_head', 'carved_pumpkin']) expect(seasonalBlocked('none', id), id).toBe(false);
    expect(seasonalBlocked('none', SACK_ID)).toBe(true);
    expect(seasonalBlocked('always', SACK_ID)).toBe(false);
    expect(seasonalBlocked('seasonal', SACK_ID)).toBe(false);
  });
});

describe('a world made since 7.2, even in the season', () => {
  it('grows no pumpkins, dresses no village, and has no doors to knock on', async () => {
    const { server } = await makeServer({ seed: SEED, halloween: NEW_WORLD_HALLOWEEN }, new MemoryStorage(), { clock: () => BEFORE });
    expect(server.halloweenState()).toMatchObject({ active: false, reason: 'none', inSeason: true });
    const g = server.overworld.generator as OverworldGenerator;
    const v = g.villageAt(VILLAGE.x, VILLAGE.z)!;
    await loadArea(server, v.bounds.x0, v.bounds.z0, v.bounds.x1, v.bounds.z1);
    expect(server.halloween!.placed).toBe(0);
    expect(server.villages!.record(v.village!.key)?.kind ?? 'normal').not.toBe('trick');
    const { conn, player } = await join(server, 'Ann', 'uuid-ann');
    player.setPos(VILLAGE.x, 80, VILLAGE.z);
    tick(server, 25);
    expect(conn.last('knock_doors')?.doors ?? []).toEqual([]);
    // Its players are told: Halloween off, and why
    expect(conn.last('welcome')!.world.halloween).toMatchObject({ active: false, setting: 'none' });
    await server.stop();
  }, 240000);

  it('the sack and candy are not to be had: no recipe, not from the creative menu, /give or the Admin Panel', async () => {
    const { server } = await makeServer({ seed: 'after-items', mode: 'creative', cheats: true, halloween: NEW_WORLD_HALLOWEEN }, new MemoryStorage(), { clock: () => BEFORE });
    const { conn, player } = await join(server, 'Op', 'uuid-op');
    const has = (id: string): boolean => [...Array(41).keys()].some((i) => player.inventory.get(i)?.id === num(id));
    // The creative menu: picked, or put into a slot
    for (const id of SEASONAL_ITEMS) {
      server.handle(conn, { t: 'creative_pick', item: { id: num(id), count: 1 } });
      server.handle(conn, { t: 'creative_set', slot: 36, item: { id: num(id), count: 1 } });
      expect(has(id), id).toBe(false);
    }
    // ...but costume heads, as ever
    server.handle(conn, { t: 'creative_set', slot: 37, item: { id: num('zombie_head'), count: 1 } });
    expect(has('zombie_head')).toBe(true);
    // /give and the Admin Panel's items
    server.handle(conn, { t: 'chat', text: `/give ${SACK_ID} 1 Op` });
    server.handle(conn, { t: 'chat', text: '/give king_sized_candy 5' });
    expect(admin(server, conn, { a: 'give', item: 'hallow_pumpkin', count: 1 }).ok).toBe(false);
    expect(has(SACK_ID) || has('king_sized_candy') || has('hallow_pumpkin')).toBe(false);
    expect(conn.of('chat').some((m) => /limited-time Halloween content/.test(m.text))).toBe(true);
    // No recipe for the sack
    server.interaction.containers.openCrafting(player, player.dim, Math.floor(player.x), Math.floor(player.y), Math.floor(player.z));
    const win = server.interaction.containers.windowOf(player);
    [null, 'string', null, 'white_wool', null, 'white_wool', 'white_wool', 'white_wool', 'white_wool'].forEach((id, i) => win.slots[1 + i]!.set(id ? { id: num(id), count: 1 } : null));
    win.refresh!();
    expect(win.slots[0]!.get()).toBeNull();
    await server.stop();
  }, 120000);

  it("the Admin Panel's Halloween tab: only the status and an Abandoned Village; no test turns Halloween on", async () => {
    const { server } = await makeServer({ seed: 'after-admin', cheats: true, halloween: NEW_WORLD_HALLOWEEN }, new MemoryStorage(), { clock: () => BEFORE });
    const { conn, player } = await join(server, 'Op', 'uuid-op');
    expect(admin(server, conn, { a: 'halloween', op: 'status' }).ok).toBe(true);
    for (const op of HALLOWEEN_OPS) {
      if (op === 'status' || op === 'spawn_abandoned_village') continue;
      const extra = op === 'place' ? { pumpkin: 'hallow_pumpkin' } : op === 'test' ? { content: 'on' } : op === 'give_candy' ? { candy: 'regular' } : op === 'trick' ? { trick: 'herobrine' } : op === 'door_tp' ? { door: 0 } : {};
      const r = admin(server, conn, { a: 'halloween', op, ...extra });
      expect(r.ok, op).toBe(false);
      expect(r.text, op).toMatch(/made after the Halloween season/);
    }
    expect(server.halloweenState().active).toBe(false);
    expect([...Array(41).keys()].some((i) => [SACK_ID, ...Object.values(CANDY_ITEM)].includes(items[player.inventory.get(i)?.id ?? 0]!.id))).toBe(false);
    // Abandoned Villages are not seasonal
    player.setPos(player.x + 300, player.y, player.z);
    const r = admin(server, conn, { a: 'halloween', op: 'spawn_abandoned_village' });
    expect(r.ok, r.text).toBe(true);
    await server.stop();
  }, 240000);
});

describe('worlds made before 7.2', () => {
  it('keep their Halloween: an Always on world after the season, and a Seasonal one in it', async () => {
    const after = HALLOWEEN_ENDS_AT + 60_000;
    const always = await makeServer({ seed: 'kept', halloween: 'always' }, new MemoryStorage(), { clock: () => after });
    expect(always.server.halloweenState()).toMatchObject({ active: true, reason: 'always' });
    const { conn } = await join(always.server, 'Op', 'uuid-op');
    always.server.level.cheats = true;
    expect(admin(always.server, conn, { a: 'halloween', op: 'give_sack' }).ok).toBe(true);
    await always.server.stop();
    const seasonal = await makeServer({ seed: 'kept' }, new MemoryStorage(), { clock: () => BEFORE });
    expect(seasonal.server.halloweenState()).toMatchObject({ active: true, reason: 'season' });
    await seasonal.server.stop();
  }, 120000);
});
