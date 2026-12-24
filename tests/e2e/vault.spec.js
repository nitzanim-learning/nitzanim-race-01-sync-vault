import { test as base, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
const prefix = 'nitzanim_v1_';
const complete = `${prefix}station01_complete`;
const teamKey = `${prefix}team_name`;
const startKey = `${prefix}start_time`;
const other = `${prefix}station02_complete`;
const manifesto = `${prefix}station03_manifesto`;
const scope = './';
const syntheticPin = '6042';
const fixtureDigest = createHash('sha256').update(syntheticPin).digest('hex');
const next = 'https://nitzanim-learning.github.io/nitzanim-race-hub/';
const photo = 'https://nitzanim-learning.github.io/nitzanim-race-02-group-photo/';
const test = base.extend({
  page: async ({ page, baseURL }, use) => {
    await page.addInitScript(() => sessionStorage.setItem("nitzanim_v5_station01_splash", "1"));
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    if (!process.env.STATION_LIVE) {
      const allowed = new URL(baseURL).origin;
      await page.context().route('**/*', route => new URL(route.request().url()).origin === allowed ? route.continue() : route.abort());
    }
    await page.route('**/js/race-assist.js', async route => {
      const response = await route.fetch({ maxRedirects: 0 });
      const source = await response.text();
      const body = source.replace(/(const digest = ')[a-f0-9]{64}/, `$1${fixtureDigest}`);
      expect(response.ok() && body !== source).toBeTruthy();
      await route.fulfill({ response, body });
    });
    await page.routeWebSocket(/^wss:\/\/[^/]+\.supabase\.(co|in|com)\//, () => {});
    await page.context().route(/^https:\/\/[^/]+\.supabase\.(co|in|com)\//, route => {
      const request = route.request();
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
      if (request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/race_teams')) return route.fulfill({ status: 201, headers, json:[{...request.postDataJSON(),started_at:new Date(Date.now()-1000).toISOString()}] });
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

test('after six local completions show the standings link instead of a ticking clock', async ({ page, context }) => {
  const observedPosts = [];
  context.on('request', request => { if (request.method() === 'POST') observedPosts.push(request.url()); });
  await page.addInitScript(() => {
    if (sessionStorage.getItem('finish-fixture')) return;
    sessionStorage.setItem('finish-fixture', '1');
    const key = 'nitzanim_v1_';
    localStorage.setItem(key + 'team_name', 'צוות בדיקת תצוגה');
    localStorage.setItem(key + 'hub_registered_team', 'צוות בדיקת תצוגה');
    localStorage.setItem(key + 'start_time', String(Date.now() - 10000));
    for (let i = 1; i <= 5; i++) localStorage.setItem(key + `station0${i}_complete`, i % 2 ? '1' : 'true');
  });
  await page.goto(scope);
  const clock = page.locator('#race-timer'), saved = page.locator('#race-local-finish');
  await expect(clock).toBeVisible();
  await expect(saved).toBeHidden();
  const prior = await clock.textContent();
  await expect.poll(() => clock.textContent(), { timeout: 4000 }).not.toBe(prior);
  await page.evaluate(() => {
    localStorage.setItem('nitzanim_v1_station06_complete', '1');
    window.dispatchEvent(new Event('race:station-complete'));
  });
  await expect(clock).toBeHidden();
  await expect(saved.getByRole('status')).toHaveText('6 מתוך 6 שמורות במכשיר. את הזמן לדירוג בדקו בחיבור לרשת:');
  await expect(saved.getByRole('link', { name: 'לוח התוצאות' })).toHaveAttribute('href', 'https://nitzanim-learning.github.io/nitzanim-race-hub/scoreboard.html');
  await expect(page.locator('[data-race-entry-summary]')).not.toContainText('הזמן רץ');
  expect(await page.evaluate(() => localStorage.getItem('nitzanim_v1_hub_finished_at'))).toBeNull();
  await page.reload();
  await expect(saved).toBeVisible();
  await expect(clock).toBeHidden();
  const helper = await context.newPage();
  const helperURL = new URL('finish-test-helper.html', page.url()).href;
  await helper.route(helperURL, route => route.fulfill({contentType:'text/html', body:'<title>Same-origin test helper</title>'}));
  await helper.goto(helperURL);
  await helper.evaluate(() => localStorage.removeItem('nitzanim_v1_station06_complete'));
  await expect(clock).toBeVisible();
  await expect(saved).toBeHidden();
  await helper.evaluate(() => localStorage.setItem('nitzanim_v1_station06_complete', 'true'));
  await expect(clock).toBeHidden();
  await expect(saved).toBeVisible();
  await helper.close();
  expect(observedPosts.filter(url => url.includes('/rest/v1/race_progress'))).toEqual([]);
});

test('map is RTL and team registration is write-once across reloads', async ({ page, context }) => {
  await page.goto(scope);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const map = await openMap(page);
  await expect(map.locator('.route-node')).toHaveCount(6);
  await expect(map.locator('[aria-current=step]')).toContainText('כספת ניצנים');
  await expect(map).toHaveAttribute('data-route-state', 'empty');
  await axe(page);
  await page.locator('[data-race-entry] summary').click();
  await page.locator('#race-entry-name').fill('קבוצת   הבדיקה');
  await page.getByRole('button', { name: 'הרשמה לדירוג והתחלת השעון' }).click();
  await expect(page.locator('#race-entry-name')).toHaveValue('קבוצת הבדיקה');
  const started = await page.evaluate(key => localStorage.getItem(key), startKey);
  expect(Number(started)).toBeGreaterThan(0);
  const peer = await context.newPage();
  await peer.goto(scope);
  await peer.evaluate(([mark, text]) => { localStorage.setItem(mark, 'true'); localStorage.setItem(text, 'כוח לקבוצה'); }, [other, manifesto]);
  await expect(map.getByRole('link', { name: /קליק קבוצתי/ })).toHaveAttribute('href', photo);
  await peer.close();
  await page.reload();
  await expect(page.locator('[data-race-entry] form')).toBeHidden();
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
  await page.locator('#staff-pin').fill(syntheticPin);
  await page.getByRole('button', { name: 'אישור מדריכה' }).click();
  if (await page.locator('#staff-release').isVisible()) await page.locator('#staff-release').click();
  await expect(page.locator('#pass')).toHaveText('NIZ-1K9');
  await expect(page.getByRole('link', { name: /^למפת המרוץ$/ })).toHaveAttribute('href', next);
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


test('blocked local storage keeps gameplay available and explains the map status', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get: () => { throw new DOMException('Blocked for test', 'SecurityError'); } });
  });
  await page.goto(scope);
  const map = await openMap(page);
  await expect(map).toHaveAttribute('data-route-state', 'error');
  await expect(map.locator('#route-state')).toContainText('המשחק עדיין זמין');
  await expect(page.locator('#create')).toBeEnabled();
  await page.locator('#create').click();
  await expect(page.getByRole('heading', { name:'בחרו מסוף' })).toBeVisible();
});

const demoPin = async page => {
  await page.locator('#help').click();
  await page.locator('#staff-pin').fill(syntheticPin);
  await page.locator('#staff-form button[type=submit], #staff-form button.primary').click();
};

test('V5: PIN opens a menu, isolated demo writes nothing, explicit release records once', async ({ page, context }) => {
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
  await page.locator('[data-race-entry] summary').click();
  await page.locator('#race-entry-name').fill('כינוי לבדיקה');
  await page.getByRole('button', { name: 'הרשמה לדירוג והתחלת השעון' }).click();
  await expect(page.locator('#race-welcome-text')).toContainText('כינוי לבדיקה');
  await expect(page.locator('#race-timer')).toBeVisible();
  await demoPin(page);
  await expect(page.locator('#staff-release')).toBeVisible();
  await expect(page.locator('[data-station-practice]')).toBeHidden();
  await expect(page.locator('#pass')).toHaveCount(0);
  expect(posts).toEqual([]);
  await axe(page);
  await page.locator('#staff-demo-button').click();
  await page.locator('#demo-steps').getByRole('button', { name: /סיום ובונוס/ }).click();
  await expect(page.locator('#demo-heading')).toHaveText('סיום ובונוס');
  await axe(page);
  await page.locator('#station-demo').getByRole('button', { name: 'סיום הדגמה' }).click();
  await expect(page.locator('#race-entry-name')).toHaveValue('כינוי לבדיקה');
  expect(await page.evaluate(key => localStorage.getItem(key), complete)).toBeNull();
  expect(posts).toEqual([]);
  await demoPin(page);
  await page.locator('#staff-release').click();
  await expect(page.locator('#pass')).toHaveText('NIZ-1K9');
  await expect.poll(() => posts).toEqual([{ team_name: 'כינוי לבדיקה', station: 1 }]);
  const toast = page.locator('#station-toast');
  await expect(toast).toContainText('הושלמה');
  const overlap = await toast.evaluate(node => {
    const a = node.getBoundingClientRect();
    const b = document.querySelector('#race-return-nav > .race-return-map').getBoundingClientRect();
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  });
  expect(overlap, 'completion toast does not cover the persistent map return').toBe(false);
  if (process.env.CAPTURE_COMPLETE) await page.screenshot({path:`/downloads/vault-completion-clear-${page.viewportSize().width}.png`,animations:'disabled'});
  const practice = page.locator('[data-station-practice]');
  const clockBefore = await page.evaluate(key => localStorage.getItem(key), startKey);
  await expect(practice).toBeVisible();
  await expect(practice.locator(':scope > summary')).toContainText('תרגול בלבד');
  await practice.locator(':scope > summary').click();
  const clues = practice.locator('[data-relay-clue]');
  await expect(clues).toHaveCount(3);
  await expect(practice.locator('[data-relay-clue][open]')).toHaveCount(0);
  await clues.nth(0).locator('summary').click();
  await expect(clues.nth(0).locator('p')).toContainText('מיד לפני האנטנה');
  await clues.nth(1).locator('summary').click();
  await expect(clues.nth(0)).not.toHaveAttribute('open', '');
  await expect(clues.nth(1).locator('p')).toBeVisible();
  await clues.nth(2).locator('summary').click();
  await expect(clues.nth(1)).not.toHaveAttribute('open', '');
  await expect(clues.nth(2).locator('p')).toBeVisible();
  await expect(practice.locator(':scope > div > .race-practice-actions [data-practice-answer]')).toHaveCount(4);
  await practice.locator(':scope > div > .race-practice-actions [data-practice-answer="false"]').first().click();
  await expect(practice.locator(':scope > div > [data-practice-feedback]')).toContainText('עוד ניסיון');
  await practice.locator(':scope > div > .race-practice-actions [data-practice-answer="true"]').click();
  await expect(practice.locator(':scope > div > [data-practice-feedback]')).toContainText('נכון');
  if (process.env.CAPTURE_RELAY) {
    await expect(page.locator('#station-toast')).toHaveText('', {timeout:10000});
    await practice.locator('[data-relay-clue]').last().evaluate(n=>n.scrollIntoView({block:'center'}));
    await page.screenshot({path:`/downloads/vault-relay-${page.viewportSize().width}.png`,animations:'disabled'});
  }
  const readback = practice.locator('#relay-readback');
  await expect(readback).not.toHaveAttribute('open', '');
  await readback.locator(':scope > summary').click();
  const cases = readback.locator(':scope > [data-vault-rehearsal-round]');
  await cases.first().locator('[data-practice-answer="false"]').click();
  await expect(cases.first().getByRole('status')).toContainText('לא אומר אם מותר');
  await cases.first().locator('[data-practice-answer="true"]').press('Enter');
  await expect(cases.first().getByRole('status')).toContainText('שומרת על הסדר');
  await cases.last().locator('[data-practice-answer="true"]').click();
  await expect(cases.last().getByRole('status')).toContainText('נקודת ייחוס');
  const gap = readback.locator('[data-vault-clue-lab]');
  const query = gap.locator('[data-clue-query]');
  const result = gap.locator('[data-clue-result]');
  await expect(result).toBeHidden();
  await query.first().click();
  await expect(gap.getByRole('status').first()).toContainText('את זה כבר ידעתן');
  await expect(result).toBeHidden();
  await query.last().press('Enter');
  await expect(result).toBeVisible();
  await result.getByRole('button', {name:'בחצר'}).click();
  await expect(result.getByRole('status')).toContainText('עיגול ולא כוכב');
  await result.getByRole('button', {name:'בגשר'}).press('Enter');
  await expect(result.getByRole('status')).toContainText('הגשר מתאים לשני הרמזים');
  if (process.env.CAPTURE_GAP) {
    await expect(page.locator('#station-toast')).toHaveText('', {timeout:10000});
    await gap.evaluate(node => window.scrollBy(0, node.getBoundingClientRect().top - 119));
    await page.screenshot({path:`/downloads/vault-question-${page.viewportSize().width}.png`,animations:'disabled'});
  }
  await query.first().click();
  await expect(result).toBeHidden();
  await expect(result.getByRole('status', {includeHidden:true})).toBeEmpty();
  await query.last().click();
  await expect(result.getByRole('button', {name:'בגשר'})).toHaveAttribute('aria-pressed', 'false');
  await axe(page);
  if (process.env.CAPTURE_READBACK) {
    await readback.evaluate(n=>n.scrollIntoView({block:'center'}));
    await page.screenshot({path:`/downloads/vault-readback-${page.viewportSize().width}.png`,animations:'disabled'});
  }
  await practice.locator('[data-practice-skip]').click();
  await expect(practice).not.toHaveAttribute('open', '');
  await expect(practice.locator(':scope > summary')).toBeFocused();
  await expect(result).toBeHidden();
  await expect(readback).not.toHaveAttribute('open', '');
  await expect(page.locator('#pass')).toHaveText('NIZ-1K9');
  expect(await page.evaluate(key => localStorage.getItem(key), startKey)).toBe(clockBefore);
  expect(posts).toHaveLength(1);

  await page.reload();
  await expect(page.locator('#pass')).toHaveText('NIZ-1K9');
  expect(posts).toHaveLength(1);
  await page.locator('.v5-letter summary').click();
  await expect(page.locator('.v5-letter strong')).toHaveText('נ');
  await page.locator('#simon-panel summary').click();
  await axe(page);
  await waitForOfflineShell(page);
  await context.setOffline(true);
  await page.reload({waitUntil:'domcontentloaded'});
  await expect(page.locator('#pass')).toHaveText('NIZ-1K9');
  await practice.locator(':scope > summary').click();
  await readback.locator(':scope > summary').click();
  await expect(result).toBeHidden();
  await query.last().press('Enter');
  await result.getByRole('button', {name:'בגשר'}).press('Enter');
  await expect(result.getByRole('status')).toContainText('הגשר מתאים לשני הרמזים');
  expect(posts).toHaveLength(1);
  await context.setOffline(false);
});

test('V5: Simon replays an incorrect sequence and opens the optional bonus; trivia can be skipped', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.install();
  await page.addInitScript(() => { Math.random = () => 0; });
  await page.goto(scope);
  test.skip(!await page.locator('#mission').count(), 'V4 staging shell');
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

test('optional clue rehearsal gives feedback without touching room, finish or clock', async ({ page }) => {
  await page.goto(scope);
  const practice = page.locator('#vault-rehearsal');
  await expect(practice).toBeVisible();
  await expect(page.locator('#create')).toBeEnabled();
  await practice.locator(':scope > summary').click();
  const round = practice.locator('[data-vault-rehearsal-round]');
  await round.first().locator('details summary').click();
  await expect(round.first().locator('details p')).toBeVisible();
  await round.first().locator('[data-practice-answer="false"]').first().click();
  await expect(round.first().locator('[role="status"]')).toContainText('עוד ניסיון');
  await round.first().locator('[data-practice-answer="true"]').click();
  await expect(round.first().locator('[role="status"]')).toContainText('נכון');
  await round.last().locator('[data-practice-answer="true"]').press('Enter');
  await expect(round.last().locator('[role="status"]')).toContainText('נכון');
  await expect(page.locator('#create')).toBeEnabled();
  await expect(page.locator('#pass')).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), startKey)).toBeNull();
  expect(await page.evaluate(key => localStorage.getItem(key), complete)).toBeNull();
  await axe(page);
});

test('rooms are the only entry, hints are progressive, and the cached shell gives offline guidance', async ({ page, context }) => {
  await page.goto(scope);
  await expect(page.getByRole('heading', { name: 'משחקות יחד ב־2 עד 20 טלפונים' })).toBeVisible();
  await expect(page.locator('#create')).toBeEnabled();
  await expect(page.locator('#offline, #quick-offline, #local-start')).toHaveCount(0);
  await waitForOfflineShell(page);
  await page.clock.install();
  const hint = page.locator('#station-hint');
  await page.locator('#room').fill('AB');
  await page.clock.fastForward(22000);
  await expect(hint).toBeHidden();
  await page.locator('#room').fill('ABCD');
  await page.clock.fastForward(22000);
  await expect(hint).toBeHidden();
  await page.clock.fastForward(24000);
  await hint.locator('button').click();
  await expect(hint.locator('[role=status]')).toContainText('רק היא');
  await hint.locator('button').click();
  await expect(hint.locator('[role=status]')).toContainText('מזינות את הקוד');
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page.locator('#lobby-info')).toContainText('התחברו לרשת');
  await expect(page.locator('#create')).toBeDisabled();
  await expect(page.locator('#room-form button')).toBeDisabled();
  await expect(page.locator('#help')).toBeVisible();
});

test('joining the same room needs three distinct terminals before starting', async ({ page, context }) => {
  await context.routeWebSocket('**/*', () => {});
  await page.addInitScript(() => sessionStorage.setItem('nitzanim_v1_vault_device', 'test-room-terminal-A'));
  await page.goto(scope);
  await page.locator('#create').click();
  const code = await page.locator('#room-tag').textContent();
  expect(code).toMatch(/^[A-Z]{5}$/);
  await page.locator('[data-role=A]').click();
  const peers = [];
  for (const role of ['B', 'C']) {
    await expect(page.locator('#start')).toBeDisabled();
    const peer = await context.newPage(); peers.push(peer);
    await peer.addInitScript(nextRole => {
      sessionStorage.setItem('nitzanim_v5_station01_splash', '1');
      sessionStorage.setItem('nitzanim_v1_vault_device', `test-room-terminal-${nextRole}`);
    }, role);
    await peer.goto(page.url());
    await peer.locator('#room').fill(code);
    await peer.locator('#room-form button').click();
    await expect(peer.locator('#room-tag')).toHaveText(code);
    await peer.locator(`[data-role=${role}]`).click();
  }
  for (const terminal of [page, ...peers]) await expect(terminal.locator('#start')).toBeEnabled({ timeout: 9000 });
  await page.locator('#start').click();
  for (const terminal of [page, ...peers]) {
    await expect(terminal.getByRole('heading', { name: 'מפת התא' })).toBeVisible();
    await expect(terminal.locator('#quick-offline, #local-start')).toHaveCount(0);
  }
  const help = page.locator('#panel > .race-assist-button');
  await help.click();
  const dialog = page.locator('.race-assist-dialog');
  await dialog.locator('input').fill('1111');
  await dialog.locator('button[type=submit]').click();
  await expect(dialog.getByRole('status')).toContainText('הקוד לא מתאים');
  await expect(page.locator('#mission-index')).toHaveText('מנעול 1 מתוך 4');
  await dialog.locator('input').fill(syntheticPin);
  await dialog.locator('button[type=submit]').click();
  await expect(dialog).toBeHidden();
  for (const terminal of [page, ...peers]) await expect(terminal.locator('#mission-index')).toHaveText('מנעול 2 מתוך 4');
  expect(await page.evaluate(key => localStorage.getItem(key), complete)).toBeNull();
  for (const peer of peers) await peer.close();
});
