import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { configFor, missionFor } from '../../js/vault-campaign-missions.js';
import { createCampaign, MISSION_COUNT, ROLES, vaultPartners } from '../../js/vault-campaign-state.js';

const stored = 'nitzanim_v1_station01_room_resume';
const supabase = /^https:\/\/[^/]+\.supabase\.(co|in|com)\//;
const realtime = /^wss:\/\/[^/]+\.supabase\.(co|in|com)\//;
const stateOf = page => page.evaluate(key => JSON.parse(sessionStorage.getItem(key)).state, stored);

// In-process Phoenix/Supabase wire simulator. Contexts never connect to the
// outside WebSocket. Binary game broadcasts are relayed as ordinary incoming
// Realtime messages, allowing actual room/client code to run in separate contexts.
function broker() {
  const members = new Map();
  const topicMessages = [];
  let dropped = false;
  function accept(socket) {
    let topic = '';
    const send = (to, packet) => { try { to.send(JSON.stringify(packet)); } catch { /* refreshed or closed terminal */ } };
    socket.onClose(() => members.get(topic)?.delete(socket));
    socket.onMessage(packet => {
      if (!Buffer.isBuffer(packet)) {
        const [joinRef, ref, name, event] = JSON.parse(packet);
        if (event === 'phx_join') {
          topic = name;
          if (!members.has(topic)) members.set(topic, new Set());
          members.get(topic).add(socket);
        }
        if (event === 'phx_leave') members.get(topic)?.delete(socket);
        if (['phx_join', 'phx_leave', 'heartbeat'].includes(event)) send(socket, [joinRef, ref, name, 'phx_reply', { status: 'ok', response: {} }]);
        return;
      }
      if (packet[0] !== 3 || packet[6] !== 1) return;
      let offset = 7 + packet[1] + packet[2];
      const name = packet.subarray(offset, offset += packet[3]).toString();
      const event = packet.subarray(offset, offset += packet[4]).toString();
      if (topic !== name || event !== 'signal') return;
      const payload = JSON.parse(packet.subarray(offset + packet[5]).toString());
      topicMessages.push({ name, role: payload.role, kind: payload.kind });
      if (!dropped && payload.kind === 'attempt' && payload.role === 'B') { dropped = true; return; }
      for (const client of members.get(name) ?? []) {
        if (client !== socket) send(client, [null, null, name, 'broadcast', { type: 'broadcast', event, payload }]);
      }
    });
  }
  return { accept, topicMessages, get dropped() { return dropped; } };
}

async function phone(browser, baseURL, viewport, role, bus, posts, extraInit) {
  const context = await browser.newContext({ baseURL, viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500, serviceWorkers: 'block' });
  await context.routeWebSocket(realtime, bus.accept);
  await context.route(supabase, async route => {
    const request = route.request();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS' };
    if (request.method() === 'POST') {
      posts.push({ role, path: new URL(request.url()).pathname, body: request.postDataJSON() });
      return route.fulfill({ status: 201, headers, body: '' });
    }
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    return route.fulfill({ json: [], headers });
  });
  await context.addInitScript(id => {
    sessionStorage.setItem('nitzanim_v5_station01_splash', '1');
    sessionStorage.setItem('nitzanim_v1_vault_device', `vault-mock-${id}`);
  }, role);
  if (extraInit) await context.addInitScript(extraInit);
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.goto('./');
  return { page, context, role, errors };
}

async function pickRole(phone, code) {
  if (code) {
    await phone.page.locator('#room').fill(code);
    await phone.page.locator('#room-form button').click();
    await expect(phone.page.locator('#room-tag')).toHaveText(code);
  }
  await phone.page.locator(`[data-role=${phone.role}]`).click();
}

async function fillSolution(page, mission, answer) {
  const choices = page.locator('#mission-controls');
  const pick = key => choices.locator(`[data-choice=${JSON.stringify(key)}]`);
  if (['grid', 'shared-board'].includes(mission.type)) await pick(answer).click();
  if (mission.type === 'read-compare') {
    await pick(answer).locator('..').locator('summary').click();
    await pick(answer).click();
  }
  if (mission.type === 'pick-two') for (const key of answer) await choices.locator(`input[value=${JSON.stringify(key)}]`).check();
  if (['order', 'path'].includes(mission.type)) for (const key of answer) await pick(key).click();
  if (mission.type === 'budget') {
    for (let i = 0; i < Math.abs(answer - 6); i++) await pick(answer > 6 ? 'more' : 'less').click();
  }
  if (['match', 'classify'].includes(mission.type)) for (let i = 0; i < answer.length; i++) await choices.locator('select').nth(i).selectOption(answer[i]);
}

for (const roles of [3, 4].map(size => ROLES.slice(0,size))) {
  test(`${roles.length} isolated terminals solve all four locks over the room wire`, async ({ browser, baseURL }, info) => {
    test.setTimeout(185000);
    const viewport = info.project.use.viewport;
    const bus = broker(), posts = [], phones = [];
    try {
      const all = await Promise.all(roles.map(role => phone(browser, baseURL, viewport, role, bus, posts, role === 'A' ? () => {
        window.__vaultOscillators = [];
        const original = AudioContext.prototype.createOscillator;
        AudioContext.prototype.createOscillator = function () {
          const oscillator = original.call(this);
          window.__vaultOscillators.push(oscillator);
          return oscillator;
        };
      } : null)));
      phones.push(...all);
      if (process.env.VAULT_CAMPAIGN_SCREENSHOTS) console.log(`loaded ${roles.length} phones`);
      const host = phones[0].page;
      const screenshot = async (label, selector) => {
        if (!process.env.VAULT_CAMPAIGN_SCREENSHOTS || roles.length !== 3) return;
        await expect(host.locator('#station-toast')).toHaveText('');
        await host.locator(selector).scrollIntoViewIfNeeded();
        await host.screenshot({ path: `/downloads/vault-free-${label}-${viewport.width}.png`, animations: 'disabled' });
      };
      await expect(host.locator('#pass')).toHaveCount(0);
      await host.evaluate(() => {
        localStorage.setItem('nitzanim_v1_team_name', 'צוות בדיקה מבודד');
        localStorage.setItem('nitzanim_v1_hub_registered_team', 'צוות בדיקה מבודד');
        localStorage.setItem('nitzanim_v1_start_time', String(Date.now()-1000));
      });
      await host.locator('#room-size').selectOption(String(roles.length));
      await host.locator('#sound').click();
      await host.locator('#create').click();
      const code = await host.locator('#room-tag').textContent();
      await pickRole(phones[0]);
      await expect(host.locator('#start')).toBeDisabled();
      await Promise.all(phones.slice(1,-1).map(peer => pickRole(peer, code)));
      await expect(host.locator('#start')).toBeDisabled();
      await pickRole(phones.at(-1), code);
      await expect(host.locator('#status')).toHaveText(`${roles.length} מתוך ${roles.length} מסופים פעילים`, { timeout: 12000 });
      // Start from a follower to verify the leader routes the request.
      await phones[1].page.locator('#start').click();
      await expect(host.locator('#mission-index')).toHaveText('מנעול 1 מתוך 4');
      if (process.env.VAULT_CAMPAIGN_SCREENSHOTS) console.log(`started ${roles.length} phones`);
      await screenshot('map', '#mission-clue');
      const wrong = host.locator('#mission-controls button').filter({ hasNotText: configFor(await stateOf(host), 'A')[0] }).first();
      await wrong.focus();
      await host.keyboard.press('Enter');
      await host.locator('#mission-submit').click();
      await expect(host.locator('#mission-status')).toContainText('לא התקבלה');
      if (roles.length === 3) {
        const axe = await new AxeBuilder({ page: host }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
        expect(axe.violations.map(rule => ({ id: rule.id, nodes: rule.nodes.map(node => node.target) }))).toEqual([]);
      }
      for (let i = 0; i < MISSION_COUNT; i++) {
        const mission = missionFor(i);
        await Promise.all(phones.map(async p => {
          await expect(p.page.locator('#active-terminal-id')).toHaveText(p.role);
          expect(await p.page.locator('#active-terminal-id').evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(40);
          await expect(p.page.locator('#mission-index')).toHaveText(`מנעול ${i + 1} מתוך 4`);
          await expect(p.page.getByRole('heading', { name: mission.title, exact: true })).toBeVisible();
          const state = await stateOf(p.page);
          expect(state.group).toEqual(roles);
          const { clueFrom, clueFor: peer } = vaultPartners(state.group, p.role);
          expect(clueFrom).not.toBe(peer);
          await expect(p.page.locator('#mission-from')).toHaveText(`הרמז שאת צריכה: בקשי אותו ממסוף ${clueFrom}.`);
          const outgoing = mission.id === 'gear' ? 'תארי את התמונות למסוף' : 'הקריאי אותו למסוף';
          await expect(p.page.locator('#mission-clue h3')).toHaveText(`הרמז שאת נותנת: ${outgoing} ${peer}`);
          if (mission.id === 'gear') {
            await expect(p.page.locator('#mission-clue p')).toHaveText('');
            await expect(p.page.locator('#mission-clue img')).toHaveCount(2);
            await expect.poll(() => p.page.locator('#mission-clue img').evaluateAll(items => items.map(item => item.complete && item.naturalWidth > 0 ? item.getAttribute('src').split('/').at(-1).split('.')[0].replace(/^gear-/, '') : 'pending'))).toEqual(configFor(state, peer)[0]);
            await expect(p.page.locator('#mission-controls img')).toHaveCount(0);
          } else await expect(p.page.locator('#mission-clue p')).toHaveText(configFor(state, peer)[1]);
          await expect(p.page.locator('#pass')).toHaveCount(0);
        }));
        const state = await stateOf(host);
        if (i === 1) await screenshot('gear', '#mission-clue');
        if (i === MISSION_COUNT - 1) {
          const used = [];
          for (const p of phones) {
            const slots = configFor(state, p.role)[0];
            const slot = slots.find(option => !used.includes(option));
            for (const taken of used) await expect(p.page.locator(`[data-choice=${JSON.stringify(taken)}]`)).toBeDisabled();
            await fillSolution(p.page, mission, slot);
            await p.page.locator('#mission-submit').click();
            if (used.length === 1) await screenshot('shifts', '#mission-submit');
            if (used.length < roles.length - 1) await expect(p.page.locator('#mission-status')).toContainText('המסוף שלך אישר');
            used.push(slot);
          }
          break;
        }
        await fillSolution(host, mission, configFor(state, 'A')[0]);
        await host.locator('#mission-submit').click();
        await expect(host.locator('#mission-status')).toContainText('המסוף שלך אישר');
        if (i === 1 && roles.length === 3) {
          const absent = phones.at(-1);
          await absent.context.setOffline(true);
          await expect(absent.page.locator('#mission-status')).toContainText('הטלפון הזה לא מחובר');
          await expect(phones[1].page.locator('#mission-submit')).toBeDisabled({ timeout: 12000 });
          await expect(phones[1].page.locator('#mission-status')).toContainText(`מחכות לחיבור של מסוף ${absent.role}`, { timeout: 12000 });
          await expect(phones[1].page.locator('fieldset')).toHaveJSProperty('disabled', true);
          await expect(host.locator('#mission-status')).toContainText('התשובות שאושרו נשמרו.');
          await screenshot('reconnect', '#mission-status');
          await expect(host.locator('#mission-progress-text')).toHaveText('1 מתוך 3 מסופים אישרו');
          await absent.context.setOffline(false);
          await host.reload();
          await expect(host.locator('#mission-status')).toContainText('המסוף שלך אישר');
          await expect(host.locator('#mission-index')).toHaveText('מנעול 2 מתוך 4');
        }
        await Promise.all(phones.slice(1).map(async p => {
          await fillSolution(p.page, mission, configFor(state, p.role)[0]);
          await p.page.locator('#mission-submit').click();
        }));
      }
      for (const p of phones) {
        await expect(p.page.locator('#pass')).toHaveText('NIZ-1K9');
        await p.page.locator('.v5-letter summary').click();
        await expect(p.page.locator('.v5-letter strong')).toHaveText('נ');
        await expect(p.page.locator('.race-finish-link')).toHaveAttribute('href', 'https://nitzanim-learning.github.io/nitzanim-race-hub/');
        expect(p.errors).toEqual([]);
      }
      expect(bus.dropped).toBe(true);
      expect(new Set(bus.topicMessages.filter(msg => msg.kind === 'peer' && msg.role).map(msg => msg.role))).toEqual(new Set(roles));
      expect(new Set(bus.topicMessages.map(msg => msg.name))).toEqual(new Set([`realtime:nitzanim-vault-v4-${code}`]));
      await expect.poll(() => posts.filter(post => post.role === 'A')).toEqual([{ role: 'A', path: '/rest/v1/race_progress', body: { team_name: 'צוות בדיקה מבודד', station: 1 } }]);
      if (roles.length === 4) expect(await host.evaluate(() => window.__vaultOscillators.filter(tone => tone.type === 'sine').length)).toBe(4);
      await screenshot('finish', '#pass');
      await host.reload();
      await expect(host.locator('#pass')).toHaveText('NIZ-1K9');
      expect(await host.evaluate(() => window.__vaultOscillators.length)).toBe(0);
      expect(posts.filter(post => post.role === 'A')).toHaveLength(1);
    } finally {
      await Promise.all(phones.map(p => p.context.close()));
    }
  });
}

test('an old room is not treated as finished; in-context hints stay quiet until inactivity', async ({ browser, baseURL }, info) => {
  const bus = broker(), posts = [];
  const a = await phone(browser, baseURL, info.project.use.viewport, 'A', bus, posts, () => {
    sessionStorage.setItem('nitzanim_v1_station01_room_resume', JSON.stringify({ mode: 'room', room: 'VNQN', role: 'A', state: { version: 1, stage: 'LOCK_4_CHAIN' } }));
  });
  const peers = [];
  try {
    await expect(a.page.locator('#old-room-notice')).toBeVisible();
    await a.page.locator('#create').click();
    const code = await a.page.locator('#room-tag').textContent();
    await pickRole(a);
    await expect(a.page.locator('#pass')).toHaveCount(0);
    for (const role of ['B', 'C']) {
      const p = await phone(browser, baseURL, info.project.use.viewport, role, bus, posts);
      peers.push(p);
      await pickRole(p, code);
    }
    await a.page.locator('#start').click();
    await expect(a.page.locator('#mission-index')).toHaveText('מנעול 1 מתוך 4');
    await a.page.clock.install();
    await a.page.locator('#mission-controls button').first().click();
    await a.page.clock.fastForward(44000);
    await expect(a.page.locator('#station-hint')).toBeHidden();
    await a.page.clock.fastForward(2000);
    await a.page.locator('#station-hint button').click();
    await expect(a.page.locator('#station-hint-text')).toHaveText(missionFor(0).hints[0]);
    await a.page.locator('#station-hint button').click();
    await expect(a.page.locator('#station-hint-text')).toHaveText(missionFor(0).hints[1]);
    expect(posts).toEqual([]);
  } finally {
    await Promise.all([a, ...peers].map(p => p.context.close()));
  }
});


test('one offline browser plays all four locks, both turns and bonus while official state stays untouched', async ({ browser, baseURL }, info) => {
  const viewport = info.project.use.viewport;
  const context = await browser.newContext({ baseURL, viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500, reducedMotion: 'reduce' });
  const writes = [], sockets = [];
  const seed = 27841;
  const capture = async (page, name) => {
    if (process.env.VAULT_SOLO_CAPTURE) await page.screenshot({ path: `/downloads/station01-solo-${name}-${viewport.width}.png`, animations: 'disabled' });
  };
  try {
    await context.routeWebSocket('**/*', ws => { sockets.push(ws.url()); ws.close(); });
    await context.route('**/*', route => {
      const r = route.request();
      if (!['GET','HEAD'].includes(r.method())) writes.push(r.url());
      return ['GET','HEAD'].includes(r.method()) && new URL(r.url()).origin === new URL(baseURL).origin ? route.continue() : route.abort();
    });
    await context.addInitScript(number => {
      const random = crypto.getRandomValues.bind(crypto);
      crypto.getRandomValues = input => {
        if (input instanceof Uint32Array && input.length === 1) { input[0] = number; return input; }
        return random(input);
      };
      sessionStorage.setItem('nitzanim_v5_station01_splash', '1');
      localStorage.setItem('nitzanim_v1_start_time', String(Date.now() - 5000));
    }, seed);
    const page = await context.newPage();
    await page.goto('./');
    await expect(page.locator('#create')).toBeEnabled();
    const official = () => page.evaluate(() => [localStorage.getItem('nitzanim_v1_start_time'), localStorage.getItem('nitzanim_v1_station01_complete'), sessionStorage.getItem('nitzanim_v1_station01_room_resume')]);
    const before = await official();
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    await context.setOffline(true);
    await expect(page.locator('#create')).toBeDisabled();
    await page.getByText('בדיקה לבד במכשיר אחד', { exact: true }).click();
    await page.getByRole('button', { name: 'התחלת בדיקה לבד' }).click();
    await expect(page.locator('#mission-index')).toHaveText('מנעול 1 מתוך 4');
    const campaign = createCampaign(['A', 'B'], seed);
    const options = page.locator('#mission-controls');
    for (let index = 0; index < MISSION_COUNT; index++) {
      const model = { ...campaign, mission: index };
      const mission = missionFor(index);
      let first;
      for (const role of model.group) {
        await expect(page.locator('#mission-role')).toHaveText(`מסוף ${role}`);
        await expect(page.locator('#mission-clue h3')).toHaveText(`הרמז ממסוף ${role === 'A' ? 'B' : 'A'}`);
        if (index === 1 && role === 'A') {
          await expect(page.locator('#mission-clue img')).toHaveCount(2);
          await expect.poll(() => page.locator('#mission-clue img').evaluateAll(images => images.every(image => image.naturalWidth > 0))).toBe(true);
          await capture(page, 'picture');
        }
        let [answer] = configFor(model, role);
        if (index === 0 && role === 'A') {
          const wrong = mission.options.find(value => value !== answer);
          await options.locator(`[data-choice=${JSON.stringify(wrong)}]`).click();
          await page.locator('#mission-submit').click();
          await expect(page.locator('#mission-status')).toContainText('הבחירה לא התקבלה');
          await expect(page.locator('#mission-role')).toHaveText('מסוף A');
        }
        if (mission.type === 'shared-board') {
          if (first) await expect(options.locator(`[data-choice=${JSON.stringify(first)}]`)).toBeDisabled();
          answer = answer.find(option => option !== first);
          if (!first) first = answer;
        }
        await fillSolution(page, mission, answer);
        await page.locator('#mission-submit').click();
      }
    }
    await expect(page.getByRole('heading', { name: 'בדיקת הכספת הושלמה' })).toBeFocused();
    await expect(page.locator('#pass')).toHaveCount(0);
    const practice = page.locator('[data-station-practice="1"]');
    await practice.locator(':scope > summary').click();
    await practice.getByRole('button', { name: 'סוללה, אנטנה, מפתח, תיק' }).click();
    await expect(practice.locator('[data-practice-answer="true"]').first()).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#simon-panel')).toBeVisible();
    await expect(page.locator('#race-return-nav a')).toHaveAttribute('href', /#stations-heading$/);
    await page.getByRole('heading', { name: 'בדיקת הכספת הושלמה' }).evaluate(node => node.scrollIntoView({block: 'center'}));
    await capture(page, 'finish');
    expect(await official()).toEqual(before);
    expect(writes).toEqual([]);
    expect(sockets).toEqual([]);
    await page.getByRole('button', { name: 'חזרה למסלול הקבוצתי' }).click();
    await context.setOffline(false);
    await expect(page.locator('#create')).toBeEnabled();
    await expect(page.locator('#room-size')).toHaveValue('3');
  } finally { await context.close(); }
});
