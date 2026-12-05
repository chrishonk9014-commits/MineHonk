/**
 * 7.2: in a world made after the Halloween season (its setting 'none'),
 * the limited-time Halloween items are not offered: not in the creative
 * menu, nor the Admin Panel's item list (the server refuses them anyway).
 */
import { SEASONAL_ITEMS } from '../../common/halloween/seasonal';

let noHalloween = false;

/** The world being played has no Halloween (from its world info). */
export function setNoHalloween(v: boolean): void {
  noHalloween = v;
}

/** Whether an item is left out of the menus here. */
export function seasonalHidden(id: string): boolean {
  return noHalloween && SEASONAL_ITEMS.has(id);
}
