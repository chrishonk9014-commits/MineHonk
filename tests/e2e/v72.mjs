/**
 * 7.2 in the browser: after the Halloween season. The title screen is
 * plain (no Halloween look or words); Create World offers no Halloween
 * option; a new world has no Halloween content: nothing seasonal in the
 * creative menu (costume heads still are), /give refuses it, the Admin
 * Panel's Halloween tab offers only an Abandoned Village, and the Trick or
 * Treat! quest and its advancement are gone. Screenshots: tests/e2e/out/v72-*.png.
 *
 *   npx vite build && node tests/e2e/v72.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const OUT = path.resolve('tests/e2e/out');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 4198;
const checks = [];
const check = (name, ok) => {
  checks.push([name, !!ok]);
  console.log(ok ? 'ok  ' : 'FAIL', name);
};
const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: ['ignore', 'pipe', 'pipe'], detached: true });
process.on('exit', () => {
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch {}
});
await new Promise((r) => server.stdout.on('data', (d) => String(d).includes(String(PORT)) && r()));
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const top = () => page.locator('.screens > .screen:not(.hidden)').last();
const button = (text) => top().locator('button', { hasText: text });

// ------------------------------------------------------------------ the title screen (today: after the season)
await page.goto(`http://localhost:${PORT}/`);
await page.getByText('Singleplayer').waitFor({ timeout: 30000 });
await page.waitForFunction(() => window.minehonk?.panorama?.ready, null, { timeout: 120000 }).catch(() => {});
await page.waitForTimeout(1500);
const t = await page.evaluate(() => ({ scene: window.minehonk.panorama?.sceneName ?? '', logo: document.querySelector('.logo')?.className ?? '', edition: document.querySelector('.logo-edition')?.textContent ?? '', splash: document.querySelector('.splash')?.textContent ?? '', footer: document.querySelector('.footer')?.textContent ?? '' }));
check(`the title screen is plain: "${t.edition}", "${t.splash}", "${t.footer}", scene ${t.scene}`, !/halloween/.test(t.logo) && /^Version \d+\.\d+\.\d+$/.test(t.edition) && !/Halloween/i.test(`${t.edition} ${t.splash} ${t.footer}`) && !/haunted|trick|pumpkin|ghost/.test(t.scene));
await page.screenshot({ path: `${OUT}/v72-title.png` });

// ------------------------------------------------------------------ Create World: no Halloween option
await page.getByText('Singleplayer').click();
await page.getByText('Create New World').first().click();
await top().locator('input').first().fill('After the Season');
for (let i = 0; i < 6 && !(await button('Game Mode:').textContent()).includes('Creative'); i++) await button('Game Mode:').click();
await page.getByText('More World Options...').click();
check('Create World has no Halloween option', (await top().locator('button', { hasText: 'Halloween' }).count()) === 0);
await page.screenshot({ path: `${OUT}/v72-world-options.png` });
if ((await button('Allow Cheats: OFF').count()) > 0) await button('Allow Cheats: OFF').click();
await button('Create New World').last().click();
await page.waitForFunction(() => window.minehonk?.game?.joined && document.querySelector('.loading')?.classList.contains('hidden'), null, { timeout: 180000 });
await page.waitForTimeout(1500);
const info = await page.evaluate(() => window.minehonk.game.worldInfo.halloween);
check(`a new world has no Halloween (${JSON.stringify(info)})`, info?.active === false && info.setting === 'none' && info.reason === 'none');

// ------------------------------------------------------------------ the creative menu and /give
await page.evaluate(() => window.minehonk.game.openInventory());
const search = page.locator('input[placeholder="Search items..."]');
await search.waitFor({ timeout: 10000 });
const found = async (q) => {
  await search.fill(q);
  await search.dispatchEvent('input');
  await page.waitForTimeout(300);
  return page.locator('.scrollgrid .slot .content').count();
};
const seasonal = { candy: await found('candy'), sack: await found('sack'), hallow: await found('hallow'), ember: await found('ember pumpkin'), data: await found('data pumpkin') };
check(`nothing seasonal in the creative menu (${JSON.stringify(seasonal)})`, Object.values(seasonal).every((n) => n === 0));
const heads = await found('zombie head');
check(`...costume heads still are (${heads})`, heads >= 1);
await search.fill('');
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
await page.evaluate(() => window.minehonk.game.send({ t: 'chat', text: '/give trick_or_treat_sack' }));
await page.waitForTimeout(800);
const chat = await page.evaluate(() => [...document.querySelectorAll('.chat .line')].map((e) => e.textContent).join('\n'));
check('/give refuses the sack: limited-time Halloween content', /limited-time Halloween content/.test(chat));

// ------------------------------------------------------------------ the Admin Panel's Halloween tab
await page.evaluate(() => window.minehonk.openAdmin());
await page.locator('.admin-panel').waitFor();
await page.locator('.admin-tab[data-tab="halloween"]').dispatchEvent('mousedown');
await page.waitForTimeout(1500);
const tab = await page.locator('.admin-body').innerText();
const visible = async (sel) => page.locator(sel).first().isVisible().catch(() => false);
check('the Halloween tab says this world has none', /made after the Halloween season/.test(tab));
check('...and offers only an Abandoned Village', (await visible('.halloween-spawn-abandoned')) && !(await visible('.halloween-spawn-trick')) && !(await visible('.halloween-give-sack')) && !(await visible('.halloween-content-on')) && !(await visible('.halloween-ghost')));
await page.screenshot({ path: `${OUT}/v72-admin.png` });
await page.keyboard.press('Escape');
await page.waitForTimeout(300);

// ------------------------------------------------------------------ no quest, and its advancement only for those who earned it
const tracker = await page.evaluate(() => document.querySelector('.quest-tracker:not(.hidden)')?.textContent ?? '');
check(`no Trick or Treat! quest ("${tracker}")`, !/Trick or Treat!/.test(tracker));
await page.evaluate(() => window.minehonk.openAchievements());
await page.waitForTimeout(800);
await page.locator('.screen:not(.hidden) button.chip', { hasText: 'Halloween' }).click();
await page.waitForTimeout(800);
const adv = await page.locator('.screen:not(.hidden) .adv-list').innerText();
check('the Halloween advancements are there, but not the quest\'s', /Ghost Town/.test(adv) && !/Trick or Treat!/.test(adv));
await page.screenshot({ path: `${OUT}/v72-advancements.png` });

check(`no page errors (${errors.join(' | ').slice(0, 300)})`, errors.length === 0);
await browser.close();
const failed = checks.filter(([, ok]) => !ok);
console.log(failed.length ? `V72 E2E: FAIL (${failed.length})` : 'V72 E2E: PASS');
process.exit(failed.length ? 1 : 0);
