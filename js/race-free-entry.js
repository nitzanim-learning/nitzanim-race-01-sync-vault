(() => {
  'use strict';
  const root = document.querySelector('[data-race-entry]');
  if (!root || window.top !== window.self) { if (root) root.hidden = true; return; }
  const config = {"projectUrl": "https://dqskpereaqhyyqgpgmkz.supabase.co/", "key": "sb_publishable_a5njpQB-JT1mu4XW_8jHSw_cD2bUQ7f"};
  const prefix = 'nitzanim_v1_';
  const marker = 'hub_registered_team';
  const greeting = root.querySelector('[data-race-entry-summary]');
  const details = root.querySelector('details');
  const form = root.querySelector('form');
  const name = form.querySelector('input');
  const rank = form.querySelector('[type="submit"]');
  const local = form.querySelector('[data-race-local]');
  const help = root.querySelector('[data-race-entry-help]');
  const status = root.querySelector('[data-race-entry-status]');
  const read = key => { try { return localStorage.getItem(prefix + key); } catch { return null; } };
  const write = (key, value) => { try { localStorage.setItem(prefix + key, value); return true; } catch { return false; } };
  const stateKey = /^nitzanim_v1_(team_name|start_time|hub_registered_team|station0[1-6]_complete)$/;
  const currentName = () => (read('team_name') || '').trim();
  const official = () => {
    const team = currentName();
    const start = Number(read('start_time'));
    return team && team === read(marker) && Number.isFinite(start) && start > 0 ? { team, start } : null;
  };
  const localCompletionCount = () => [1, 2, 3, 4, 5, 6].filter(station => ['true', '1'].includes(read(`station0${station}_complete`))).length;
  const begun = () => localCompletionCount() > 0;
  const showLocalFinish = started => {
    const finish = document.getElementById('race-local-finish');
    const status = document.getElementById('race-local-finish-status');
    const allSaved = started && localCompletionCount() === 6;
    if (finish && status && finish.hidden === allSaved) {
      finish.hidden = !allSaved;
      status.textContent = allSaved ? '6 מתוך 6 שמורות במכשיר. את הזמן לדירוג בדקו בחיבור לרשת:' : '';
    }
    return allSaved;
  };
  window.RaceFreeEntry = Object.freeze({ progressTeam: () => official()?.team || 'קבוצה', showLocalFinish });
  let busy = false;
  const tell = text => { status.textContent = text; };
  const repaint = () => {
    const registered = official();
    const count = localCompletionCount(), alreadyStarted = count > 0;
    const online = navigator.onLine;
    const saved = currentName();
    greeting.textContent = registered ? (count === 6 ? 'כינוי הקבוצה נשמר · 6 מתוך 6 במכשיר' : 'כינוי הקבוצה נשמר והזמן רץ') : saved ? 'כינוי הקבוצה והדירוג' : 'התחלתן כאן? בחרו כינוי לפני המשימה';
    form.hidden = !!registered || (alreadyStarted && !!saved);
    rank.disabled = busy || !online || alreadyStarted;
    local.disabled = busy;
    name.readOnly = busy;
    if (registered) {
      const team = document.createElement('bdi'); team.textContent = registered.team;
      help.replaceChildren('נרשמתן בשם ', team, count === 6 ? '. כל שש התחנות שמורות במכשיר; את הזמן לדירוג בדקו בלוח התוצאות בחיבור לרשת.' : '. סרקו את התחנה שאליה הגעתן באותו טלפון ובאותו דפדפן.');
    } else if (alreadyStarted) {
      help.textContent = 'כבר שמורה במכשיר השלמה בלי זינוק רשמי. אפשר להמשיך ולשמור כינוי לתעודה, ללא דירוג זמן.';
    } else if (!online) {
      help.textContent = 'אין חיבור לרישום לדירוג. אפשר לשמור כינוי במכשיר בלבד, או לחכות לחיבור ולהירשם לפני ההשלמה הראשונה.';
    } else {
      help.textContent = 'בטלפון אחד לקבוצה, בחרו כינוי ייחודי בלי שמות אישיים והירשמו לפני המשימה כדי להתחיל את השעון. סרקו את כל התחנות באותו טלפון, בכל סדר.';
    }
    if (saved && !name.value) name.value = saved;
  };
  function nickname() {
    const value = name.value.normalize('NFC').trim().replace(/\s+/gu, ' ');
    const size = Array.from(value).length;
    if (size < 2 || size > 40 || value === 'קבוצה' || /[\p{Cc}\p{Cf}]/u.test(value)) {
      name.setAttribute('aria-invalid', 'true');
      tell('בחרו כינוי ייחודי באורך 2 עד 40 תווים.');
      name.focus();
      return '';
    }
    name.removeAttribute('aria-invalid');
    return value;
  }
  const announce = () => window.dispatchEvent(new Event('race:registration'));
  local.addEventListener('click', () => {
    if (busy || official()) return;
    const team = nickname();
    if (!team) return;
    if (!write('team_name', team)) { tell('הדפדפן לא מאפשר לשמור את הכינוי.'); return; }
    name.value = team;
    tell('הכינוי נשמר במכשיר הזה בלבד. לא התחיל זמן לדירוג.');
    repaint(); announce();
  });
  const register = async team => {
    if (official()) { tell('הקבוצה כבר רשומה במכשיר הזה.'); return; }
    if (!navigator.onLine || begun()) { tell('לא ניתן להתחיל דירוג במצב הזה.'); return; }
    if (!write('race_storage_probe', '1')) { tell('הדפדפן לא מאפשר לשמור רישום. נסו בדפדפן אחר.'); return; }
    try { localStorage.removeItem(`${prefix}race_storage_probe`); } catch { /* already confirmed storage */ }
    tell('שומרות כינוי ומקבלות זמן התחלה מהשרת…');
    const endpoint = new URL('rest/v1/race_teams', config.projectUrl);
    endpoint.searchParams.set('select', 'team_name,started_at');
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: { apikey: config.key, 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: JSON.stringify({ team_name: team }), signal: AbortSignal.timeout(8000),
      });
      if (response.status === 409) {
        name.setAttribute('aria-invalid', 'true');
        tell('הכינוי כבר תפוס. בחרו כינוי אחר. אם ניסיתן והוא נרשם בלי אישור במכשיר, פנו למדריכה.');
        name.focus();
        return;
      }
      if (!response.ok) throw new Error('Registration not confirmed');
      const [record] = await response.json();
      const started = Date.parse(record?.started_at);
      if (record?.team_name !== team || !Number.isFinite(started)) throw new Error('Invalid registration response');
      if (!write('team_name', team) || !write('start_time', String(started)) || !write(marker, team)) {
        tell('השרת קיבל את הכינוי, אבל אי אפשר לשמור את האישור במכשיר. פנו למדריכה.');
        return;
      }
      name.value = team;
      tell('נרשמתן! הזמן התחיל. המשיכו במשימה שנמצאת כאן.');
      announce();
      details.querySelector('summary').focus({ preventScroll: true });
    } catch {
      tell('לא קיבלנו אישור מהשרת. נסו שוב, או שמרו את הכינוי במכשיר בלי דירוג.');
    }
  };
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (busy || official() || rank.disabled) return;
    const team = nickname();
    if (!team) return;
    busy = true;
    repaint();
    try {
      if (navigator.locks?.request) await navigator.locks.request('nitzanim-v1-race-registration', () => register(team));
      else await register(team);
    } finally { busy = false; repaint(); }
  });
  name.addEventListener('input', () => name.removeAttribute('aria-invalid'));
  for (const event of ['online', 'offline', 'pageshow']) window.addEventListener(event, repaint);
  window.addEventListener('storage', event => { if (event.key === null || stateKey.test(event.key)) repaint(); });
  details.addEventListener('toggle', repaint);
  window.addEventListener('race:station-complete', repaint);
  window.addEventListener('focusin', event => { if (root.contains(event.target)) repaint(); });
  root.hidden = false;
  repaint();
  if (!read('race_opening_seen') && write('race_opening_seen', '1')) {
    if (!official() && !begun() && !matchMedia('(prefers-reduced-motion: reduce)').matches) root.classList.add('race-entry-arrival');
  }
})();
