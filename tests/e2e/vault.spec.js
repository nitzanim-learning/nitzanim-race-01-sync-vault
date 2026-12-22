import { test as base, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
const prefix = 'nitzanim_v1_';
const complete = `${prefix}station01_complete`;
const teamKey = `${prefix}team_name`;
const startKey = `${prefix}start_time`;
const other = `${prefix}station02_complete`;
const manifesto = `${prefix}station03_manifesto`;
const scope = './';
const next = 'https://nitzanim-learning.github.io/nitzanim-race-02-group-photo/';
const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    await page.addInitScript(() => sessionStorage.setItem("nitzanim_v5_station01_splash", "1"));
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    if (!process.env.STATION_LIVE) {
      const allowed = new URL(baseURL).origin;
      await page.context().route('**/*', route => new URL(route.request().url()).origin === allowed ? route.continue() : route.abort());
      await page.routeWebSocket('**/*', () => {});
    }
    await page.context().route('**/rest/v1/race_progress*', route => {
      const request = route.request();
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
      return request.method() === 'POST' ? route.fulfill({ status: 201, headers, body: '' }) : route.fulfill({ json: [], headers });
    });
    await use(page);
    expect(errors).toEqual([]);
  },
});

async function openMap(page) {
  const map = page.locator('#route');
  if (await map.getAttribute('open') === null) await map.locator('summary').click();
  return map;
}
async function axe(page) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze();
  expect(results.violations.map(result => ({ rule: result.id, items: result.nodes.map(item => item.target) }))).toEqual([]);
}
async function waitForOfflineShell(page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL ?? '')).toContain('sw.js');
}

test('map is RTL and team registration is write-once across reloads', async ({ page, context }) => {
  await page.goto(scope);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const map = await openMap(page);
  await expect(map.locator('.route-node')).toHaveCount(6);
  await expect(map.locator('[aria-current=step]')).toContainText('כספת ניצנים');
  await expect(map).toHaveAttribute('data-route-state', 'empty');
  await axe(page);
  await page.locator('#team-name').fill('קבוצת   הבדיקה');
  await page.getByRole('button', { name: 'שמירת שם' }).click();
  await expect(page.locator('#team-name')).toHaveValue('קבוצת הבדיקה');
  const started = await page.evaluate(key => localStorage.getItem(key), startKey);
  expect(Number(started)).toBeGreaterThan(0);
  const peer = await context.newPage();
  await peer.goto(scope);
  await peer.evaluate(([mark, text]) => { localStorage.setItem(mark, 'true'); localStorage.setItem(text, 'כוח לקבוצה'); }, [other, manifesto]);
  await expect(map.getByRole('link', { name: /קליק קבוצתי/ })).toHaveAttribute('href', next);
  await peer.close();
  await page.reload();
  await expect(page.locator('#team-name')).toHaveValue('קבוצת הבדיקה');
  await expect(page.locator('#team-name')).not.toBeEditable();
  await expect(page.getByRole('button', { name: 'שמירת שם' })).toBeDisabled();
  expect(await page.evaluate(keys => keys.map(key => localStorage.getItem(key)), [teamKey, startKey, other, manifesto, complete])).toEqual(['קבוצת הבדיקה', started, 'true', 'כוח לקבוצה', null]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
});

test('short press does not open staff gate; a long press does; wrong code changes nothing', async ({ page }) => {
  await page.goto(scope);
  await page.locator('#logo').click();
  await expect(page.locator('#staff-dialog')).not.toBeVisible();
  await page.locator('#logo').focus();
  await page.keyboard.down('Enter');
  await expect(page.locator('#staff-dialog')).toBeVisible();
  await page.keyboard.up('Enter');
  await page.locator('#staff-pin').fill('1111');
  await page.getByRole('button', { name: 'אישור מדריכה' }).click();
  await expect(page.getByRole('alert')).toHaveText('הקוד לא מתאים. נסי שוב.');
  expect(await page.evaluate(key => localStorage.getItem(key), complete)).toBeNull();
  await axe(page);
  await page.locator('#staff-pin').fill('2912');
  await page.getByRole('button', { name: 'אישור מדריכה' }).click();
  if (await page.locator('#staff-release').isVisible()) await page.locator('#staff-release').click();
  await expect(page.locator('#pass')).toHaveText('NIZ-1K9');
  await expect(page.getByRole('link', { name: /עברו לתחנה הבאה/ })).toHaveAttribute('href', next);
  await expect((await openMap(page)).locator('#route-count')).toHaveText('1 מתוך 6 הושלמו');
  expect(await page.evaluate(key => localStorage.getItem(key), complete)).toBe('true');
  await page.locator('#discussion-open').click();
  await expect(page.getByRole('dialog', { name:'עוצרות לדקה לשיחה' })).toContainText('לסמוך');
  await axe(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#discussion-open')).toBeFocused();
  await page.reload();
  await expect(page.locator('#pass')).toHaveText('NIZ-1K9');
});

test('after the first load, reload with no connection and continue the local game', async ({ page, context }) => {
  await page.goto(scope);
  await expect(page.locator('#offline')).toBeVisible();
  await waitForOfflineShell(page);
  await page.locator('#offline').click();
  await expect(page.locator('#local-start')).toBeVisible();
  try {
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('#local-start')).toBeVisible();
    await page.locator('#local-start').click();
    await expect(page.getByRole('heading', { name: 'תפסו את הגל' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'תפסו את הגל' })).toBeVisible();
    await expect(page.locator('#status')).toContainText('אישור מדריכה');
    await expect(page.locator('#pass')).toHaveCount(0);
    await page.locator('#help').click();
    await page.locator('#staff-pin').fill('2912');
    await page.getByRole('button', { name: 'אישור מדריכה' }).click();
    if (await page.locator('#staff-release').isVisible()) await page.locator('#staff-release').click();
    await expect(page.locator('#pass')).toHaveText('NIZ-1K9');
  } finally { await context.setOffline(false); }
});

test('local pulse resets on a miss and keeps energy before staff approval', async ({ page }) => {
  await page.clock.install();
  await page.addInitScript(key => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ mode: 'offline', state: { stage: 'LOCK_3_PULSE', round: 3, seq: 3, group: ['A', 'B', 'C'], quorum: 3, degraded: false, stable: 0, deadline: 0, launch: 0, presses: {}, message: '', version: 1 } }));
  }, `${prefix}station01_resume`);
  await page.goto(scope);
  const meter = page.getByRole('progressbar', { name:'אנרגיית הצוות' });
  await expect(meter).toHaveAttribute('aria-valuenow', '0');
  await page.locator('#pulse-start').evaluate(button => button.click());
  await page.clock.runFor(4320);
  await page.locator('[data-pulse=A]').evaluate(button => button.click());
  await page.clock.runFor(130);
  const v5 = !!await page.locator('#lock4').count();
  await expect(meter).toHaveAttribute('aria-valuenow', v5 ? '26' : '33');
  await page.clock.runFor(1500);
  await expect(meter).toHaveAttribute('aria-valuenow', '0');
  await page.locator('#pulse-start').evaluate(button => button.click());
  await page.clock.runFor(4320);
  await page.locator('[data-pulse]').evaluateAll(buttons => buttons.forEach(button => button.click()));
  await expect(meter).toHaveAttribute('aria-valuenow', v5 ? '80' : '100');
  if (v5) {
    await expect(page.getByRole('heading', { name: 'מחברות את השרשרת' })).toBeVisible();
    await expect(page.locator('#pulse-confetti')).toBeHidden();
  } else {
    await expect(page.locator('#pulse-confetti')).not.toHaveAttribute('hidden', '');
    await expect(page.locator('#approve')).toBeVisible();
  }
  expect(await page.evaluate(key => localStorage.getItem(key), complete)).toBeNull();
  await page.reload();
  await expect(meter).toHaveAttribute('aria-valuenow', v5 ? '80' : '100');
});

test('audio is off initially, toggles from a gesture, and resets on refresh', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(scope);
  const sound = page.locator('#sound');
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await sound.evaluate(button => button.click());
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await sound.click();
  await page.reload();
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
});

test('local locks follow the intended order and split hints still work', async ({ page }) => {
  await page.clock.install();
  await page.goto(scope);
  await page.locator('#offline').click();
  await page.locator('#local-start').click();
  await expect(page.getByRole('heading', { name:'תפסו את הגל' })).toBeVisible();
  await page.clock.runFor(23_000);
  await expect(page.getByRole('heading', { name:'כל מסוף רואה חלק אחר' })).toBeVisible();
  const order = (await page.locator('#clues strong').textContent()).split(/\s*·\s*/);
  const digits = {};
  for (let i = 0; i < 2; i++) {
    await page.locator('#clues button').click();
    for (const info of await page.locator('#clues .clue').allTextContents()) {
      const pair = info.match(/([αβγδ])\s*(\d)$/u);
      if (pair) digits[pair[1]] = pair[2];
    }
  }
  const code = order.map(symbol => digits[symbol]).join('');
  expect(code).toMatch(/^\d{4}$/);
  await page.locator('#retry').click();
  await page.locator('#digits').fill(code);
  await page.locator('#submit-digits').click();
  await expect(page.locator('#split-msg')).not.toBeEmpty();
  await page.locator('#voltage-buttons button').first().click();
  await page.locator('#voltage-buttons button').last().click();
  await page.clock.runFor(200);
  await page.locator('#submit-digits').click();
  await expect(page.getByRole('heading', { name:'שלוש, שתיים, אחת, פולס!' })).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), complete)).toBeNull();
});

test('blocked local storage keeps gameplay available and explains the map status', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get: () => { throw new DOMException('Blocked for test', 'SecurityError'); } });
  });
  await page.goto(scope);
  const map = await openMap(page);
  await expect(map).toHaveAttribute('data-route-state', 'error');
  await expect(map.locator('#route-state')).toContainText('המשחק עדיין זמין');
  await page.locator('#offline').click();
  await page.locator('#local-start').click();
  await expect(page.getByRole('heading', { name:'תפסו את הגל' })).toBeVisible();
});

const demoPin = async page => {
  await page.locator('#help').click();
  await page.locator('#staff-pin').fill('2912');
  await page.locator('#staff-form button[type=submit], #staff-form button.primary').click();
};

test('V5: PIN opens a menu, isolated demo writes nothing, explicit release records once', async ({ page }) => {
  const posts = [];
  await page.route('**/rest/v1/race_progress*', route => {
    const request = route.request();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
    if (request.method() === 'POST') { posts.push(request.postDataJSON()); return route.fulfill({ status: 201, headers, body: '' }); }
    const team = Array.from({ length: 6 }, (_, i) => ({ station: i + 1, team_name: 'כינוי א' }));
    return route.fulfill({ headers, json: [...team, ...team.map(row => ({ ...row, team_name: 'קבוצה' })), team[0]] });
  });
  await page.goto(scope);
  test.skip(!await page.locator('#station-demo').count(), 'V4 staging shell');
  await expect(page.locator('#race-global')).toContainText('קבוצה אחת');
  await expect(page.locator('#race-timer')).toBeHidden();
  await page.locator('#team-name').fill('כינוי לבדיקה');
  await page.getByRole('button', { name: 'שמירת שם' }).click();
  await expect(page.locator('#race-welcome-text')).toContainText('כינוי לבדיקה');
  await expect(page.locator('#race-timer')).toBeVisible();
  await demoPin(page);
  await expect(page.locator('#staff-release')).toBeVisible();
  await expect(page.locator('#pass')).toHaveCount(0);
  expect(posts).toEqual([]);
  await axe(page);
  await page.locator('#staff-demo-button').click();
  await page.locator('#demo-steps').getByRole('button', { name: /סיום ובונוס/ }).click();
  await expect(page.locator('#demo-heading')).toHaveText('סיום ובונוס');
  await axe(page);
  await page.locator('#station-demo').getByRole('button', { name: 'סיום הדגמה' }).click();
  await expect(page.locator('#team-name')).toHaveValue('כינוי לבדיקה');
  expect(await page.evaluate(key => localStorage.getItem(key), complete)).toBeNull();
  expect(posts).toEqual([]);
  await demoPin(page);
  await page.locator('#staff-release').click();
  await expect(page.locator('#pass')).toHaveText('NIZ-1K9');
  await expect.poll(() => posts).toEqual([{ team_name: 'כינוי לבדיקה', station: 1 }]);
  await page.reload();
  await expect(page.locator('#pass')).toHaveText('NIZ-1K9');
  expect(posts).toHaveLength(1);
  await page.locator('.v5-letter summary').click();
  await expect(page.locator('.v5-letter strong')).toHaveText('נ');
  await page.locator('#simon-panel summary').click();
  await axe(page);
});

test('V5: split chain and four synchronized beats work after offline reload', async ({ page, context }) => {
  await page.clock.install();
  await page.goto(scope);
  test.skip(!await page.locator('#lock4').count(), 'V4 staging shell');
  // Warm the offline shell before reloading with the seeded lock state.
  // An immediate first reload can race service-worker installation/claim.
  await waitForOfflineShell(page);
  await page.addInitScript(key => {
    if (sessionStorage.getItem('v5TestChainSeed')) return;
    sessionStorage.setItem('v5TestChainSeed', 'true');
    localStorage.setItem(key, JSON.stringify({ mode: 'offline', state: { stage: 'LOCK_4_CHAIN', round: 8, seq: 8, group: ['A', 'B', 'C'], quorum: 3, degraded: false, stable: 0, deadline: 0, launch: 0, presses: {}, message: '', version: 1 } }));
  }, `${prefix}station01_resume`);
  await page.reload();
  await waitForOfflineShell(page);
  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.locator('#race-global')).toBeHidden();
    const pieces = new Map();
    for (let i = 0; i < 3; i++) {
      const rows = await page.locator('#chain-clues [data-from]').evaluateAll(nodes => nodes.map(node => [node.dataset.from, [node.dataset.to, node.querySelector('strong').textContent]]));
      expect(rows.length).toBeGreaterThan(0);
      expect(rows.length).toBeLessThan(4);
      for (const [from, links] of rows) pieces.set(from, links);
      await page.locator('#chain-next').click();
    }
    expect(pieces.size).toBe(4);
    let key = 'התחלה', code = '';
    for (let i = 0; i < 4; i++) { const [to, digit] = pieces.get(key); code += digit; key = to; }
    await page.locator('#chain-digits').fill('0000');
    await page.locator('#chain-form button').click();
    await expect(page.locator('#chain-message')).toContainText('לא מתחברת');
    await page.locator('#chain-digits').fill(code);
    await page.locator('#chain-form button').click();
    await expect(page.getByRole('heading', { name: 'שומרות על הקצב' })).toBeVisible();
    await axe(page);
    const beat = () => page.locator('[data-beat-role]').evaluateAll(buttons => buttons.forEach(button => { if (!button.disabled) button.click(); }));
    await page.locator('#rhythm-start').evaluate(button => button.click());
    await page.clock.runFor(4530);
    await expect(page.locator('#rhythm-result')).toContainText('פספסתן');
    await expect(page.locator('[data-pulse-energy]')).toHaveAttribute('aria-valuenow', '80');
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    await page.locator('#rhythm-start').evaluate(button => button.click());
    await page.clock.runFor(3590);
    await beat();
    await expect(page.locator('#rhythm-result')).toContainText('1 מתוך 4');
    await page.clock.runFor(750);
    await beat();
    await expect(page.locator('#rhythm-result')).toContainText('2 מתוך 4');
    await page.clock.runFor(750);
    await expect(page.locator('#rhythm-clock')).toHaveText('שקט');
    await expect(page.locator('[data-beat-role]').first()).toBeDisabled();
    await page.clock.runFor(750);
    await beat();
    await page.clock.runFor(750);
    await beat();
    await expect(page.locator('#approve')).toBeVisible();
    await expect(page.locator('[data-pulse-energy]')).toHaveAttribute('aria-valuenow', '100');
    expect(await page.evaluate(key => localStorage.getItem(key), complete)).toBeNull();
    await page.reload();
    await expect(page.locator('[data-pulse-energy]')).toHaveAttribute('aria-valuenow', '100');
    await page.clock.resume();
    await page.locator('#approve').click();
    await page.locator('#staff-pin').fill('2912');
    await page.locator('#staff-form button.primary').click();
    await page.locator('#staff-release').click();
    await expect(page.locator('#pass')).toHaveText('NIZ-1K9');
  } finally { await context.setOffline(false); }
});

test('V5: Simon replays an incorrect sequence and opens the optional bonus; trivia can be skipped', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await page.addInitScript(() => { Math.random = () => 0; });
  await page.goto(scope);
  test.skip(!await page.locator('#lock4').count(), 'V4 staging shell');
  await demoPin(page);
  await page.locator('#staff-release').click();
  await page.locator('#simon-panel summary').click();
  await page.locator('#simon-start').evaluate(button => button.click());
  await expect(page.locator('#simon-signal')).toHaveText('אדום ●');
  await page.clock.runFor(2500);
  await page.locator('[data-simon="1"]').evaluate(button => button.click());
  await expect(page.locator('#simon-status')).toContainText('לא היה הצעד');
  await page.locator('#simon-replay').evaluate(button => button.click());
  await page.clock.runFor(2500);
  for (let length = 3; length <= 5; length++) {
    await page.locator('[data-simon="0"]').evaluate((button, steps) => { for (let i = 0; i < steps; i++) button.click(); }, length);
    if (length < 5) await page.clock.runFor(870 + (length + 1) * 830);
  }
  await expect(page.locator('#simon-status')).toContainText('מנעול הבונוס פתוח');
  await page.route(next, route => route.fulfill({ body: '<!doctype html><title>02</title>' }));
  await page.locator('.next').click();
  await expect(page.locator('#transfer-trivia')).toBeVisible();
  await axe(page);
  await page.locator('#trivia-answers button').first().click();
  await expect(page.locator('#trivia-feedback')).toContainText('בדיוק');
  await page.locator('#trivia-skip').click();
  await expect(page).toHaveURL(next);
});
