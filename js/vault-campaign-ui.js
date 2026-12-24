import { checkMission, missionFor, roleBrief } from './vault-campaign-missions.js';
import { applyAttempt, createCampaign, missionCount } from './vault-campaign-state.js';

const make = (tag, text = '', cls = '') => Object.assign(document.createElement(tag), { textContent: text, className: cls });
const setText = (node, text) => { if (node.textContent !== text) node.textContent = text; };
const button = (label, action, cls = 'quiet') => {
  const el = make('button', label, cls);
  el.type = 'button';
  el.addEventListener('click', action);
  return el;
};
const rows = ['א', 'ב', 'ג', 'ד'];

export function mountMission(panel, state, role, submit, { solo = false } = {}) {
  const brief = roleBrief(state, role);
  const title = panel.querySelector('h2');
  const field = panel.querySelector('fieldset');
  const box = panel.querySelector('#mission-controls');
  const send = panel.querySelector('#mission-submit');
  const status = panel.querySelector('#mission-status');
  const progress = panel.querySelector('#mission-progress');
  if (!brief) {
    title.textContent = 'החדר כבר במשימה';
    field.hidden = true;
    panel.querySelector('#mission-clue').hidden = true;
    panel.querySelector('#mission-from').hidden = true;
    setText(status, 'בחרתן מסוף שלא השתתף בתחילת החדר. חזרו לחדר בטלפון שכבר השתתף, או פתחו חדר חדש.');
    return () => {};
  }

  const { mission, clueFrom, clueFor } = brief;
  const { peerText, peerImages } = solo ? roleBrief(state, clueFrom) : brief;
  title.textContent = mission.title;
  panel.querySelector('#mission-index').textContent = `מנעול ${state.mission + 1} מתוך ${missionCount(state.version)}`;
  panel.querySelector('#mission-role').textContent = `מסוף ${role}`;
  const soloInstructions = {
    grid: 'קראו את הרמז ובחרו את התא שמתאים למפה.',
    'pick-two': 'התבוננו בתמונות ובחרו בדיוק את שני הפריטים שמופיעים ברמז.',
    path: 'קראו את רצף השערים ברמז ובחרו שלושה כיוונים במפה.',
    'shared-board': 'בחרו משמרת פנויה שלא מופיעה ברמז. אי אפשר לבחור משמרת שכבר נתפסה.',
  };
  panel.querySelector('#mission-instruction').textContent = solo ? soloInstructions[mission.type] ?? mission.instruction : mission.instruction;
  const terminal = id => make('bdi', id);
  if (solo) {
    panel.querySelector('#mission-from').textContent = 'שני המסופים באותו מכשיר. אחרי תשובה נכונה תעברו לתור הבא.';
    send.textContent = 'בדיקת תשובה';
  } else panel.querySelector('#mission-from').replaceChildren(
    make('strong', 'הרמז שאת צריכה:'), ' בקשי אותו ממסוף ', terminal(clueFrom), '.'
  );
  if (solo) panel.querySelector('#mission-clue h3').textContent = `הרמז ממסוף ${clueFrom}`;
  else panel.querySelector('#mission-clue h3').replaceChildren(
    peerImages ? 'הרמז שאת נותנת: תארי את התמונות למסוף ' : 'הרמז שאת נותנת: הקריאי אותו למסוף ',
    terminal(clueFor)
  );
  const clue = panel.querySelector('#mission-clue p');
  if (peerImages) {
    clue.classList.add('mission-gear-images');
    clue.replaceChildren(...peerImages.map(({id, label}) => {
      const icon = document.createElement('img');
      icon.src = `./assets/gear-${id}.svg`;
      icon.alt = label;
      icon.width = 88;
      icon.height = 58;
      return icon;
    }));
  } else clue.textContent = peerText;
  progress.max = state.group.length;

  let answer = null, hasNewInput = false, lastReceipt = 0, paused = true, done = false, sending = false;
  let blockedSlots = [];
  let refreshBoard;
  const valid = () => {
    if (mission.type === 'shared-board') return typeof answer === 'string' && !blockedSlots.includes(answer);
    if (mission.type === 'pick-two') return answer?.length === 2;
    if (mission.type === 'order') return answer?.length === 4;
    if (mission.type === 'path' || mission.type === 'classify') return answer?.length === 3 && answer.every(Boolean);
    if (mission.type === 'match') return answer?.length === 3 && answer.every(Boolean) && new Set(answer).size === 3;
    return answer !== null;
  };
  const gates = () => {
    field.disabled = paused || done || sending;
    send.disabled = !valid() || field.disabled;
  };
  const change = value => {
    answer = value;
    hasNewInput = true;
    if (!paused && !done && !sending) setText(status, '');
    gates();
  };
  send.addEventListener('click', () => {
    if (valid() && !field.disabled) {
      hasNewInput = false;
      submit(answer);
    }
  });

  if (['grid', 'read-compare', 'shared-board'].includes(mission.type)) {
    const layout = make('div', '', `mission-options ${mission.type === 'grid' ? 'mission-grid' : ''}`);
    if (mission.type === 'grid') layout.dir = 'ltr';
    const options = mission.options.map(entry => Array.isArray(entry) ? entry : [entry, entry]);
    const picks = new Map();
    const repaint = () => {
      for (const [key, el] of picks) {
        const taken = mission.type === 'shared-board' && blockedSlots.includes(key);
        el.disabled = taken;
        el.setAttribute('aria-pressed', String(key === answer && !taken));
        if (mission.type === 'shared-board') setText(el, taken ? `${key} · תפוסה` : key);
      }
    };
    for (const [key, label] of options) {
      let control;
      if (mission.type === 'read-compare') {
        const item = make('details', '', 'mission-message');
        item.append(make('summary', `הודעה ${picks.size + 1}`), make('p', label));
        control = button('בחירת ההודעה הזאת', () => { change(key); repaint(); });
        control.setAttribute('aria-label', `בחירת הודעה ${picks.size + 1}`);
        item.append(control);
        layout.append(item);
      } else {
        control = button(label, () => { change(key); repaint(); });
        layout.append(control);
      }
      control.dataset.choice = key;
      if (mission.type === 'grid') control.dir = 'rtl';
      picks.set(key, control);
    }
    repaint();
    refreshBoard = repaint;
    box.append(layout);
  }

  if (mission.type === 'pick-two') {
    const layout = make('div', '', 'mission-options');
    const choices = new Set();
    const count = make('p', 'נבחרו 0 מתוך 2', 'readout');
    for (const [key, label] of mission.options) {
      const entry = make('label', label, 'mission-choice');
      const input = make('input');
      input.type = 'checkbox'; input.value = key;
      entry.prepend(input);
      layout.append(entry);
      input.addEventListener('change', () => {
        if (input.checked) choices.add(key); else choices.delete(key);
        for (const check of layout.querySelectorAll('input')) check.disabled = !check.checked && choices.size === 2;
        count.textContent = `נבחרו ${choices.size} מתוך 2`;
        change([...choices]);
      });
    }
    box.append(layout, count);
  }

  if (mission.type === 'order' || mission.type === 'path') {
    const path = mission.type === 'path';
    const max = path ? 3 : 4;
    const events = [];
    const layout = make('div', '', 'mission-options');
    const snapshot = make('p', '', 'readout');
    const map = make('div', '', 'mission-grid mission-map');
    map.dir = 'ltr';
    const coords = path ? rows.flatMap((row, y) => [1, 2, 3, 4].map((col, x) => {
      const tile = make('span', `${row}${col}`);
      tile.dir = 'rtl';
      map.append(tile);
      return { tile, x, y };
    })) : [];
    const steps = { u: [0, -1], r: [1, 0], d: [0, 1], l: [-1, 0] };
    const position = () => events.reduce(([x, y], key) => [x + steps[key][0], y + steps[key][1]], [1, 1]);
    const actions = mission.options.map(([key, title]) => {
      const el = button(title, () => { events.push(key); repaint(); });
      el.dataset.choice = key;
      layout.append(el);
      return { el, key };
    });
    const undo = button('ביטול צעד אחרון', () => { events.pop(); repaint(); });
    const clear = button('התחלה מחדש', () => { events.length = 0; repaint(); });
    const repaint = () => {
      const [x, y] = path ? position() : [0, 0];
      for (const { el, key } of actions) {
        const [dx, dy] = path ? steps[key] : [0, 0];
        el.disabled = events.length === max || (path ? x + dx < 0 || x + dx > 3 || y + dy < 0 || y + dy > 3 : events.includes(key));
      }
      for (const place of coords) place.tile.toggleAttribute('data-current', place.x === x && place.y === y);
      const names = events.map(key => mission.options.find(entry => entry[0] === key)[1]).join(' · ');
      snapshot.textContent = path ? `מיקום: ${rows[y]}${x + 1} · ${events.length} מתוך ${max} צעדים${names ? ` · ${names}` : ''}` : names || 'עדיין אין אירועים בסדר.';
      undo.disabled = clear.disabled = !events.length;
      change([...events]);
    };
    if (path) { map.setAttribute('aria-hidden', 'true'); box.append(map); }
    const tools = make('div', '', 'mission-options');
    tools.append(undo, clear);
    box.append(layout, snapshot, tools);
    repaint();
  }

  if (mission.type === 'budget') {
    let units = 6;
    const memo = make('p', '', 'readout');
    const layout = make('div', '', 'mission-options');
    const less = button('העברת יחידה לאוורור', () => { units--; repaint(); });
    const more = button('העברת יחידה לאור', () => { units++; repaint(); });
    less.dataset.choice = 'less'; more.dataset.choice = 'more';
    const repaint = () => {
      memo.textContent = `אור: ${units} יחידות · אוורור: ${12 - units} יחידות`;
      less.disabled = units === 0;
      more.disabled = units === 12;
      change(units);
    };
    layout.append(less, more);
    box.append(memo, layout);
    repaint();
  }

  if (mission.type === 'match' || mission.type === 'classify') {
    const selects = [];
    for (const [key, title] of mission.options) {
      const row = make('label', title, 'mission-select');
      const select = make('select');
      select.dataset.choice = key;
      const options = mission.type === 'match' ? [['1', 'שקע 1'], ['2', 'שקע 2'], ['3', 'שקע 3']] : [['yes', 'עוברת'], ['no', 'לא עוברת']];
      for (const [value, label] of [['', 'בחרי'], ...options]) select.append(new Option(label, value));
      selects.push(select);
      row.append(select);
      box.append(row);
      select.addEventListener('change', () => change(selects.map(item => item.value)));
    }
  }

  return (current, ready, pending, { online, connection, winners }) => {
    const receipt = current.receipt[role];
    if (receipt?.id > lastReceipt) {
      lastReceipt = receipt.id;
      hasNewInput = false;
    }
    paused = !ready;
    sending = !!pending;
    done = Object.hasOwn(current.accepted, role);
    const taken = Object.values(current.accepted);
    if (mission.type === 'shared-board') {
      blockedSlots = done ? taken.filter(entry => entry !== current.accepted[role]) : taken;
      refreshBoard?.();
    }
    progress.value = taken.length;
    setText(panel.querySelector('#mission-progress-text'), `${taken.length} מתוך ${current.group.length} מסופים אישרו`);
    const missing = paused && connection === 'online' && online ? current.group.filter(id => id !== role && !winners[id]) : [];
    let hold = '';
    if (paused) {
      if (!online) hold = 'הטלפון הזה לא מחובר. חברו אותו לרשת והישארו באותו מסוף.';
      else if (missing.length) {
        const list = new Intl.ListFormat('he', { style: 'short' }).format(missing.map(id => `מסוף ${id}`));
        hold = `מחכות לחיבור של ${list}. חזרו לאותו חדר ולאותו מסוף.`;
      } else hold = 'בודקות את החיבור לחדר. הישארו באותו מסוף.';
      hold += ' התשובות שאושרו נשמרו.';
    }
    setText(status, hold || (done ? 'המסוף שלך אישר. מחכות לשאר הצוות.' : sending ? 'ממתינות לאישור מהחדר…' : receipt && !receipt.ok && !hasNewInput ? 'הבחירה לא התקבלה. בדקו את ההנחיה או את הלוח ונסו שוב.' : ''));
    gates();
  };
}

export function createSoloVault(seed) {
  let state = createCampaign(['A', 'B'], seed);
  let attemptId = 0;
  const turn = () => state.group.find(role => !Object.hasOwn(state.accepted, role));
  return {
    view() { return { state, role: turn(), finished: state.mission === missionCount(state.version) }; },
    submit(answer) {
      const role = turn();
      const next = applyAttempt(state, { senderRole: role, attempt: { mission: state.mission, id: ++attemptId, answer }, liveRoles: state.group }, checkMission);
      const ok = next.mission !== state.mission || Object.hasOwn(next.accepted, role);
      state = next;
      return ok;
    },
  };
}

export function campaignHints(stage, version) {
  const match = /^LOCK_(\d+)$/.exec(stage);
  return match ? missionFor(Number(match[1]) - 1, version)?.hints : undefined;
}
