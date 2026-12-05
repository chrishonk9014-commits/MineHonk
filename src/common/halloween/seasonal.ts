/**
 * 7.2: the Halloween Update's limited-time items: the dimension pumpkins,
 * the Trick-or-Treat Sack and the candies. A world made since 7.2 (its
 * Halloween setting 'none', see season.ts) never has them: not from the
 * creative menu, /give or the Admin Panel. Costume heads are not among
 * them: they are found all year (Abandoned Villages, Herobrine himself).
 */
import { DIMENSION_PUMPKINS } from './blocks';
import { SACK_ID, CANDY_ITEM } from './candy';
import type { HalloweenSetting } from './season';

export const SEASONAL_ITEMS: ReadonlySet<string> = new Set([...DIMENSION_PUMPKINS.map((p) => p.id), SACK_ID, ...Object.values(CANDY_ITEM)]);

/** Whether an item may not be had in a world with this setting. */
export function seasonalBlocked(setting: HalloweenSetting, id: string): boolean {
  return setting === 'none' && SEASONAL_ITEMS.has(id);
}
