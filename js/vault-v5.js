import { supabaseUrl, anonKey } from '../realtime-config.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const get = (selector, parent = document) => parent.querySelector(selector);
const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
const read = (storage, key) => { try { return window[storage].getItem(key); } catch { return null; } };
const nameKey = 'nitzanim_v1_team_name';
const crewName = () => read('localStorage', nameKey)?.trim() || '';
export const vibrateLock = () => { if (!reduced.matches) navigator.vibrate?.(35); };

export function stampRoute() {
  if (reduced.matches) return;
  const route = get('#route');
  const mark = () => {
    const badge = route.querySelector('.route-items > li[data-complete]:first-child');
    if (!badge) return;
    badge.setAttribute('data-stamping', '');
    setTimeout(() => badge.removeAttribute('data-stamping'), 500);
  };
  if (route.open) mark();
  else route.addEventListener('toggle', function onceOpened() {
    if (route.open) { route.removeEventListener('toggle', onceOpened); mark(); }
  });
}

export function chain(round, group) {
  const symbols = ['ירח', 'כוכב', 'שמש', 'ענן'];
  const map = Object.fromEntries(group.map(role => [role, []]));
  const shift = (round % 7 + 7) % 7;
  const digits = [1, 4, 7, 9].map(digit => (digit + shift) % 10);
  const permutation = round % 2 ? [1, 3, 2, 0] : [2, 0, 3, 1];
  permutation.forEach((symbol, step) => {
    if (!group.length) return;
    map[group[(symbol + shift) % group.length]].push({
      from: step === 0 ? 'התחלה' : symbols[permutation[step - 1]],
      to: symbols[symbol], digit: digits[symbol],
    });
  });
  return { map, code: permutation.map(index => digits[index]).join('') };
}

export const rhythmSlots = [0, 1, 3, 4];
export const beatLength = 750;
export const beatWindow = 320;
export function rhythmTarget(state) {
  return state.launch && state.launch + rhythmSlots[state.stable] * beatLength;
}

let terminal = false;
export function rhythmStep(state, next, roster, now, intent, finish) {
  if (!state.launch) {
    if (intent?.kind === 'rhythm-start' && roster.includes(intent.role)) {
      Object.assign(next, { launch: now + 3500, stable: 0, presses: {}, message: '' });
    }
    return;
  }
  const target = rhythmTarget(state);
  if (intent?.kind === 'rhythm-tap' && roster.includes(intent.role) && intent.beat === state.stable &&
      next.presses[intent.role] === undefined && Math.abs(intent.ts - target) <= beatWindow && Math.abs(intent.ts - now) <= 900) {
    next.presses[intent.role] = intent.ts;
  }
  const hits = Object.values(next.presses);
  if (hits.length >= state.quorum && Math.max(...hits) - Math.min(...hits) <= 450) {
    if (state.stable === rhythmSlots.length - 1) {
      finish(intent?.offline ? 'FALLBACK_STAFF' : 'UNLOCKED');
      next.message = 'opened';
    } else Object.assign(next, { stable: state.stable + 1, presses: {} });
  } else if (now > target + beatWindow + 350) {
    Object.assign(next, { launch: 0, stable: 0, presses: {}, message: 'rhythm-missed' });
  }
}

export function initRaceChrome() {
  const timer = get('#race-timer');
  const welcome = get('#race-welcome-text');
  const render = () => {
    const name = crewName();
    welcome.textContent = name ? `צוות ${name}, הגעתן לכספת!` : 'ניצי כאן. מוכנות לפתוח את הכספת?';
    const start = Number(read('localStorage', 'nitzanim_v1_start_time'));
    const now = Date.now();
    timer.hidden = !(start > 0 && start <= now);
    if (timer.hidden) return;
    const elapsed = Math.floor((now - start) / 1000);
    const text = [Math.floor(elapsed / 60), elapsed % 60].map(x => String(x).padStart(2, '0')).join(':');
    if (timer.textContent !== text) timer.textContent = text;
  };
  render();
  setInterval(render, 1000);
  const splash = get('#race-splash');
  if (splash && !reduced.matches && read('sessionStorage', 'nitzanim_v5_station01_splash') !== '1') {
    try { sessionStorage.setItem('nitzanim_v5_station01_splash', '1'); } catch { /* Timer still closes it. */ }
    const close = () => { splash.hidden = true; if (splash.contains(document.activeElement)) get('#logo').focus(); };
    splash.hidden = false;
    splash.addEventListener('click', close, { once: true });
    splash.addEventListener('keydown', event => { if (event.key === 'Escape') close(); });
    setTimeout(close, 1080);
  }
  startProgressCount();
}

const progressUrl = new URL('rest/v1/race_progress', `${supabaseUrl}/`);
const headers = { apikey: anonKey, ...(anonKey.startsWith('eyJ') ? { Authorization: `Bearer ${anonKey}` } : {}) };
const silence = () => {};
export function reportCompletion() {
  if (terminal) return;
  terminal = true;
  if (!navigator.onLine) return;
  void fetch(progressUrl, {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ team_name: crewName() || 'קבוצה', station: 1 }), signal: AbortSignal.timeout(6000), keepalive: true,
  }).then(response => {
    if (response.ok) void updateProgressCount();
  }).catch(silence);
}
let reading = false;
async function updateProgressCount() {
  const count = get('#race-global');
  if (!navigator.onLine) { count.hidden = true; return; }
  if (reading || document.hidden) return;
  reading = true;
  try {
    const teams = new Map();
    const query = new URL(progressUrl);
    query.search = new URLSearchParams({ select: 'id,team_name,station', order: 'id.asc', limit: '500' });
    for (let offset = 0; offset < 10000; offset += 500) {
      query.searchParams.set('offset', String(offset));
      const response = await fetch(query, { headers, signal: AbortSignal.timeout(6000) });
      if (!response.ok) throw new Error('Counter unavailable');
      const rows = await response.json();
      for (const { team_name: name, station } of rows) {
        // The anonymous placeholder can represent many teams, not one verified finisher.
        if (!name || name === 'קבוצה' || station < 1 || station > 6 || !Number.isInteger(station)) continue;
        if (!teams.has(name)) teams.set(name, new Set());
        teams.get(name).add(station);
      }
      if (rows.length < 500) {
        const finishers = [...teams.values()].filter(stations => stations.size === 6).length;
        count.textContent = finishers === 1 ? 'קבוצה אחת כבר סיימה את המרוץ' : `${finishers} קבוצות כבר סיימו את המרוץ`;
        count.hidden = !navigator.onLine;
        return;
      }
    }
    count.hidden = true;
  } catch { count.hidden = true; }
  finally { reading = false; }
}
function startProgressCount() {
  void updateProgressCount();
  window.addEventListener('online', () => { void updateProgressCount(); });
  window.addEventListener('offline', () => { get('#race-global').hidden = true; });
  window.addEventListener('pageshow', event => { if (event.persisted) void updateProgressCount(); });
  setInterval(() => { void updateProgressCount(); }, 60000);
}

const trivia = [
  ['מה באמת פתח את הכספת?', ['תיאום ושיתוף מידע', 'הטלפון הכי מהיר', 'הניחוש הראשון'], 0],
  ['מה כדאי לעשות לפני שמקישות קוד מפוצל?', ['לנסות בלי לדבר', 'לשמוע מכל מסוף מה יש אצלו', 'לבחור ספרה אקראית'], 1],
  ['מה הכי עוזר בפולס קבוצתי?', ['ללחוץ מוקדם יותר מכולן', 'ללחוץ פעמיים', 'לקבוע סימן משותף לפני שלוחצות'], 2],
];
export function setupTrivia() {
  const link = get('.next');
  if (!link) return;
  const dialog = get('#transfer-trivia');
  let active = false;
  let timer;
  const next = () => {
    if (active !== true) return;
    active = false;
    clearInterval(timer);
    if (dialog.open) dialog.close();
    const deliver = () => { location.assign(link.href); };
    if (reduced.matches) { deliver(); return; }
    document.documentElement.dataset.tunnel = '';
    setTimeout(deliver, 210);
    setTimeout(() => { delete document.documentElement.dataset.tunnel; }, 800);
  };
  const bindLink = event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (active) return;
    const [question, answers, correct] = trivia[Math.floor(Math.random() * trivia.length)];
    get('#trivia-question').textContent = question;
    get('#trivia-feedback').textContent = '';
    get('#trivia-answers').replaceChildren(...answers.map((text, i) => {
      const button = make('button', text);
      button.type = 'button'; button.className = 'quiet';
      button.onclick = () => {
        get('#trivia-feedback').textContent = i === correct ? 'בדיוק! מוכנות להמשיך?' : `התשובה: ${answers[correct]}.`;
        get('#trivia-skip').textContent = 'להמשיך לתחנה הבאה';
        get('#trivia-skip').focus();
        for (const choice of get('#trivia-answers').children) choice.disabled = true;
      };
      return button;
    }));
    active = true;
    try { dialog.showModal(); } catch { next(); return; }
    get('#trivia-skip').textContent = 'דלגו ועברו לתחנה הבאה';
    get('#trivia-skip').onclick = next;
    dialog.oncancel = event => { event.preventDefault(); next(); };
    const start = performance.now();
    const paint = () => {
      const seconds = Math.max(0, Math.ceil((10000 - (performance.now() - start)) / 1000));
      get('#trivia-seconds').textContent = String(seconds);
      if (!seconds) next();
    };
    paint(); timer = setInterval(paint, 200);
  };
  link.addEventListener('click', bindLink);
}

const tones = [262, 330, 392, 523];
const signals = ['אדום ●', 'כחול ▲', 'ירוק ■', 'צהוב ◆'];
export function setupSimon(playTone) {
  const panel = get('#simon-panel');
  if (!panel) return;
  const tiles = [...panel.querySelectorAll('[data-simon]')];
  const signal = get('#simon-signal', panel), status = get('#simon-status', panel);
  let sequence = [], cursor = 0, generation = 0, ready = false;
  const disabled = value => tiles.forEach(button => { button.disabled = value; });
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const resetTiles = () => tiles.forEach(tile => tile.removeAttribute('data-lit'));
  async function play() {
    const token = ++generation;
    ready = false; cursor = 0; disabled(true); resetTiles();
    status.textContent = `רצף של ${sequence.length}. הסתכלו והקשיבו.`;
    for (const index of sequence) {
      if (token !== generation || !panel.open || !panel.isConnected) return;
      signal.textContent = signals[index];
      tiles[index].setAttribute('data-lit', '');
      if (!reduced.matches) playTone(tones[index]);
      await sleep(620);
      if (token !== generation) return;
      resetTiles(); signal.textContent = '·';
      await sleep(210);
    }
    if (token !== generation || !panel.open || !panel.isConnected) return;
    signal.textContent = 'תורכן'; status.textContent = 'חזרו על הרצף ביחד. אפשר להחליף מי לוחצת בכל צעד.';
    ready = true; disabled(false);
  }
  get('#simon-start', panel).onclick = () => { sequence = Array.from({ length: 3 }, () => Math.floor(Math.random() * 4)); void play(); };
  get('#simon-replay', panel).onclick = () => { if (sequence.length) void play(); };
  panel.addEventListener('toggle', () => { if (!panel.open) { generation++; resetTiles(); ready = false; disabled(true); signal.textContent = '·'; } });
  tiles.forEach((tile, index) => {
    tile.onclick = () => {
      if (!ready) return;
      if (!reduced.matches) playTone(tones[index]);
      if (sequence[cursor] !== index) {
        signal.textContent = 'נסו שוב'; status.textContent = 'זה לא היה הצעד הבא. אפשר להציג שוב את אותו רצף.';
        ready = false; disabled(true); get('#simon-replay', panel).focus(); return;
      }
      cursor++;
      signal.textContent = `${cursor} / ${sequence.length}`;
      if (cursor < sequence.length) return;
      ready = false; disabled(true);
      if (sequence.length === 5) { status.textContent = 'מנעול הבונוס פתוח! זכרתן את כל הרצף.'; vibrateLock(); return; }
      sequence.push(Math.floor(Math.random() * 4));
      const token = generation;
      status.textContent = 'בול. מוסיפות עוד צעד לרצף.';
      setTimeout(() => { if (token === generation) void play(); }, 850);
    };
  });
}

const demoSteps = [
  ['01 · ייצוב תדרים', 'כל המסופים בחדר מאזנים מחוגים. החדר דורש ארבע שניות יחד באזור הירוק.', '▰▰▰▰▱'],
  ['02 · קוד מפוצל', 'הרמזים מחולקים. שני מסופים מחזיקים את המתגים בזמן הקשת קוד.', 'β · α · δ · γ'],
  ['03 · פולס משותף', 'סופרות יחד ולוחצות כמעט באותו רגע. מד האנרגיה עדיין מתחת ל־100%.', '3 · 2 · 1'],
  ['04 · מנעול שרשרת', 'כל מסוף קורא חוליה אחרת. מחברות את הסוף של כל חוליה להתחלה של הבאה.', 'התחלה ← ירח ← שמש'],
  ['05 · מנעול קצב', 'לוחצות על פעימות 1, 2, 4, 5. הפעימה השלישית היא שקט.', '● ● ○ ● ●'],
  ['סיום ובונוס', 'במשחק האמיתי יופיעו קוד מעבר, אות לאיסוף ומנעול סיימון. התצוגה הזאת לא מסמנת סיום.', '✓'],
];
export function openDemo() {
  const dialog = get('#station-demo');
  const list = get('#demo-steps');
  list.replaceChildren(...demoSteps.map(([title], index) => {
    const button = make('button', title);
    button.type = 'button'; button.className = 'quiet'; button.onclick = () => paint(index);
    return button;
  }));
  function paint(index) {
    const [title, description, sample] = demoSteps[index];
    get('#demo-heading').textContent = title;
    get('#demo-copy').textContent = description;
    get('#demo-sample').textContent = sample;
    [...list.children].forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
  }
  paint(0);
  dialog.showModal();
}

export function setupRoomHints(panel) {
  const stages = {
    LOBBY: ['החליטו מי פותחת את החדר. רק היא לוחצת על פתיחת חדר.', 'השאר פותחות את התחנה בטלפונים שלהן ומזינות את הקוד שמופיע אצל מי שפתחה את החדר.'],
    ROLE_SELECT: ['בדקו שכל אחת בחרה מסוף שונה.', 'הכפתור להפעלת הכספת נפתח אחרי שכל המסופים בחדר בחרו מסוף - שניים בחדר של שני טלפונים.'],
    LOCK_1_SYNC: ['כל אחת מסתכלת על המד שלה, ולא על הטלפון של מישהי אחרת.', 'אמרו בקול כשאתן בתוך האזור הירוק, כדי שהצוות ידע מתי לחכות ומתי לתקן.'],
    LOCK_2_SPLIT_CODE: ['כל מסוף רואה מידע אחר. הקריאו בתור מה מופיע אצלכן.', 'סדרו את המידע לפי סדר הסימנים, ובקשו משתי משתתפות להחזיק את המתגים בזמן ההקלדה.'],
    LOCK_3_PULSE: ['בחרו אחת שתספור בקול לפי הטיימר.', 'שאר המסופים ממתינים לחיווי על המסך ולוחצים יחד, לא ברגע שהטיימר מתחיל.'],
    LOCK_4_CHAIN: ['קראו בקול את נקודת המוצא ואת היעד של כל חוליה.', 'כשחוליה מסתיימת בסמל, חפשו אצל מישהי אחרת חוליה שמתחילה באותו סמל.'],
    LOCK_5_RHYTHM: ['תנו לאחת לספור בקול וכל השאר עוקבות אחרי הסימון במסך.', 'אם ניסיון התפספס, חכו לספירה מחדש ותרגלו יחד בקול לפני ההקשה.']
  };
  const block = make('div', ''); block.id = 'station-hint'; block.hidden = true;
  const button = make('button', 'צריכות רמז?'); button.type = 'button'; button.className = 'quiet';
  const text = make('p', ''); text.id = 'station-hint-text'; text.setAttribute('role', 'status');
  button.setAttribute('aria-controls', text.id);
  block.append(button, text);
  let timer, step = 0, stage;
  const arm = () => {
    clearTimeout(timer);
    if (stages[stage] && block.hidden) timer = setTimeout(() => { if (block.isConnected) block.hidden = false; }, 180000);
  };
  const sync = () => {
    const next = panel.dataset.stage;
    if (next === stage && block.parentNode === panel) return;
    if (next !== stage) {
      stage = next; step = 0; block.hidden = true;
      button.textContent = 'צריכות רמז?'; text.textContent = ''; button.removeAttribute('aria-disabled'); arm();
    }
    if (stages[stage] && block.parentNode !== panel) panel.append(block);
  };
  button.addEventListener('click', () => {
    const list = stages[stage];
    if (!list || step >= list.length) return;
    text.textContent = list[step++];
    button.textContent = step === list.length ? 'קיבלתן שני רמזים' : 'רמז נוסף';
    if (step === list.length) button.setAttribute('aria-disabled', 'true');
  });
  for (const type of ['click', 'input', 'pointerdown']) panel.addEventListener(type, event => {
    if (!block.contains(event.target)) arm();
  });
  new MutationObserver(sync).observe(panel, { childList: true, attributes: true, attributeFilter: ['data-stage'] });
  sync();
}
