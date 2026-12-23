const prefix = 'nitzanim_v1_station';
const current = 1;
const destinations = [
  ['כספת ניצנים', 'nitzanim-race-01-sync-vault'],
  ['קליק קבוצתי', 'nitzanim-race-02-group-photo'],
  ['מעבדת הפתרונות', 'nitzanim-race-03-local-ai-manifesto'],
  ['מערכת הקולות', 'nitzanim-race-04-external-wall'],
  ['מעגל האמון והקול', 'nitzanim-race-05-social-circle'],
  ['מעבדת Python', 'nitzanim-race-06-python-lab'],
];
const completionKey = index => `${prefix}${String(index).padStart(2, '0')}_complete`;
const motion = matchMedia('(prefers-reduced-motion: reduce)');
const route = document.querySelector('#route');
const toast = document.querySelector('#station-toast');
let toastTimer = 0;
let approvedInSession = false;
let transition = null;

export function notifyStation(message) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toastTimer = setTimeout(() => { toast.textContent = ''; }, 3300);
}

export function renderRoute() {
  let status = 'ready';
  let completed = [];
  try {
    completed = destinations.map((_, index) => localStorage.getItem(completionKey(index + 1)) === 'true');
  } catch {
    status = 'error';
  }
  if (approvedInSession) completed[0] = true;
  const count = completed.filter(Boolean).length;
  if (!count && status === 'ready') status = 'empty';
  route.dataset.routeState = status;
  route.querySelector('#route-count').textContent = status === 'error' ? 'אין גישה לשמירה' : `${count} מתוך 6 הושלמו`;
  route.querySelector('#route-state').textContent = {
    empty: 'עוד לא נשמרה כאן תחנה שהושלמה. מתחילות בכספת!',
    ready: 'ההתקדמות נשמרת בדפדפן הזה. תחנות שהושלמו פתוחות לעיון.',
    error: 'אין גישה להתקדמות השמורה בדפדפן הזה. המשחק עדיין זמין.',
  }[status];
  const items = destinations.map(([title, slug], index) => {
    const active = index + 1 === current;
    const done = Boolean(completed[index]);
    const li = document.createElement('li');
    li.toggleAttribute('data-complete', done);
    const available = done && !active;
    const node = document.createElement(available ? 'a' : 'span');
    if (available) node.href = `https://nitzanim-learning.github.io/${slug}/`;
    node.className = 'route-node';
    if (active) node.setAttribute('aria-current', 'step');
    const number = document.createElement('bdi');
    number.dir = 'ltr';
    number.className = 'route-number';
    number.textContent = `${done ? '✓ ' : ''}${String(index + 1).padStart(2, '0')}`;
    const name = document.createElement('span');
    name.className = 'route-label';
    name.textContent = title;
    const state = document.createElement('span');
    state.className = 'route-meta';
    state.textContent = status === 'error' && !done
      ? (active ? 'כאן עכשיו' : 'מצב לא ידוע')
      : done ? (active ? 'כאן · הושלמה' : 'הושלמה') : (active ? 'כאן עכשיו' : 'טרם הושלמה');
    node.append(number, name, state);
    li.append(node);
    return li;
  });
  route.querySelector('.route-items').replaceChildren(...items);
}

export function markStationComplete(announce = true) {
  let hasSaved = false;
  try {
    const key = completionKey(current);
    if (localStorage.getItem(key) !== 'true') localStorage.setItem(key, 'true');
    hasSaved = true;
  } catch { /* Keep playing even when storage is disabled. */ }
  approvedInSession = true;
  renderRoute();
  if (announce) notifyStation(hasSaved ? 'תחנה 01 הושלמה ונשמרה במפה.' : 'תחנה 01 הושלמה. לא ניתן לשמור בדפדפן הזה.');
}

export function replaceStationPanel(panel, template, animate) {
  const paint = () => panel.replaceChildren(template.content.cloneNode(true));
  if (!animate || motion.matches) { paint(); return; }
  // A synchronous game render keeps the realtime engine and its timers unchanged.
  // The native API is reserved for same-origin navigation (CSS @view-transition).
  paint();
  clearTimeout(transition);
  panel.removeAttribute('data-entering');
  requestAnimationFrame(() => {
    panel.setAttribute('data-entering', '');
    transition = setTimeout(() => panel.removeAttribute('data-entering'), 250);
  });
}

route.open = matchMedia('(min-width: 720px)').matches;
renderRoute();
window.addEventListener('pageshow', renderRoute);
window.addEventListener('storage', event => {
  if (event.key === null || /^nitzanim_v1_station0[1-6]_complete$/.test(event.key)) renderRoute();
});
const discussion = document.querySelector('#discussion-dialog');
let discussionTrigger;
document.addEventListener('click', event => {
  const button = event.target.closest('#discussion-open');
  if (!button) return;
  discussionTrigger = button;
  discussion.querySelector('#discussion-dialog-text').textContent = document.querySelector('#discussion-question').textContent;
  discussion.showModal();
});
discussion.addEventListener('close', () => discussionTrigger?.focus());
