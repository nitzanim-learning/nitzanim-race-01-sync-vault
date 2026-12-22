import { applyAttempt, CAMPAIGN, createCampaign, isCampaign, MISSION_COUNT, ROLES, vaultGroupPresent } from './vault-campaign-state.js';
import { checkMission } from './vault-campaign-missions.js';

const ROOM_KEY = 'nitzanim_v1_station01_room_resume';
const DEVICE_KEY = 'nitzanim_v1_vault_device';
const clock = () => performance.timeOrigin + performance.now();
const ALIVE = 8000;
const validRoom = code => typeof code === 'string' && /^[A-Z]{4}$/.test(code);

function read(key) {
  try { return sessionStorage.getItem(key); } catch { return null; }
}
function write(key, value) {
  try { value === null ? sessionStorage.removeItem(key) : sessionStorage.setItem(key, value); } catch { /* play without resume */ }
}

export function createVaultRoom({ connect, draw, completed }) {
  const device = read(DEVICE_KEY) || crypto.randomUUID();
  write(DEVICE_KEY, device);
  const peers = new Map();
  let room = '', role = '', state = null, wire = null, connection = '', pending = null, migrated = false;
  let lastPeer = 0, lastState = 0, finishAt = 0, lastStart = 0, versionToken = 0;

  const elected = () => {
    const active = [...peers.values()].filter(peer => clock() - peer.seen < ALIVE);
    if (room && navigator.onLine) active.push({ device, role, seen: clock() });
    const winners = {};
    for (const entry of active.sort((a, b) => a.device.localeCompare(b.device))) {
      if (ROLES.includes(entry.role)) winners[entry.role] ??= entry.device;
    }
    return winners;
  };
  const leader = winners => Object.values(winners).sort()[0];
  const save = () => write(ROOM_KEY, room ? JSON.stringify({ mode: 'room', room, role, state, campaign: CAMPAIGN, archived: migrated }) : null);
  const send = (kind, fields = {}) => wire?.send({ version: CAMPAIGN, kind, room, device, role, ...fields });
  const sendState = () => { if (state) { lastState = clock(); send('state', { state }); } };
  const sendPeer = () => { lastPeer = clock(); send('peer', { revision: state?.revision ?? -1 }); };

  function show() {
    const winners = elected();
    const online = navigator.onLine;
    const ready = !!state && winners[role] === device && online && vaultGroupPresent(state, Object.keys(winners));
    draw({ room, role, state, winners, online, ready, migrated, connection, waiting: !!pending, ownsRole: winners[role] === device });
  }

  function setState(next) {
    if (state && next.revision <= state.revision) return;
    state = next;
    if (pending && (next.mission !== pending.attempt.mission || (next.receipt[role]?.id ?? 0) >= pending.attempt.id)) pending = null;
    save();
    show();
  }

  function checkFinished() {
    if (!finishAt && state?.mission === MISSION_COUNT && elected()[role] === device && state.group.includes(role)) {
      finishAt = clock();
      completed();
    }
  }

  function apply(senderRole, attempt, winners) {
    const next = applyAttempt(state, { senderRole, attempt, liveRoles: Object.keys(winners) }, checkMission);
    if (next === state) return;
    setState(next);
    sendState();
    checkFinished();
  }

  function start(winners) {
    if (state || leader(winners) !== device || Object.keys(winners).length < 3) return;
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    setState(createCampaign(Object.keys(winners), seed));
    sendState();
  }

  function receive(message) {
    if (!room || !navigator.onLine || message?.version !== CAMPAIGN || message.room !== room || message.device === device ||
        typeof message.device !== 'string' || message.device.length > 100 || !['', ...ROLES].includes(message.role)) return;
    const peer = peers.get(message.device);
    if (message.kind === 'leave') {
      peers.delete(message.device);
      show();
      return;
    }
    if (message.kind === 'peer') {
      if (peers.size > 40 && !peer) return;
      peers.set(message.device, { device: message.device, role: message.role, seen: clock(), revision: message.revision });
      if (!peer) sendPeer();
      if (state && message.revision < state.revision && leader(elected()) === message.device) send('replica', { state });
      show();
      return;
    }
    const winners = elected();
    const host = leader(winners);
    if (!peer || peer.role !== message.role || clock() - peer.seen >= ALIVE) return;
    const ownsRole = winners[message.role] === message.device;
    if (message.kind === 'start' && ownsRole && host === device) start(winners);
    if (message.kind === 'attempt' && ownsRole && host === device) apply(message.role, message.attempt, winners);
    if ((message.kind === 'state' && message.device === host || message.kind === 'replica' && ownsRole && host === device && state) &&
        isCampaign(message.state) && (!state || (message.state.seed === state.seed && message.state.group.join() === state.group.join()))) {
      const previous = state;
      setState(message.state);
      if (host === device && state !== previous) sendState();
      checkFinished();
    }
  }

  function openWire() {
    wire?.close();
    const token = ++versionToken;
    connection = navigator.onLine ? 'connecting' : 'offline';
    wire = connect(room, message => { if (versionToken === token) receive(message); }, status => {
      if (versionToken !== token) return;
      connection = status;
      sendPeer();
      show();
    });
    sendPeer();
  }

  function join(code, restore) {
    if (!validRoom(code)) return false;
    if (room) send('leave');
    peers.clear();
    room = code; role = ROLES.includes(restore?.role) ? restore.role : '';
    state = isCampaign(restore?.state) ? restore.state : null;
    migrated = !!restore?.archived || (!!restore?.state && !state && restore.state.stage !== 'ROLE_SELECT');
    pending = null; finishAt = 0; lastStart = 0;
    openWire(); save(); show(); checkFinished();
    return true;
  }

  function leave() {
    if (room) send('leave');
    ++versionToken;
    wire?.close(); wire = null; peers.clear();
    room = ''; role = ''; state = null; pending = null; migrated = false; finishAt = 0;
    save(); show();
  }

  function choose(next) {
    const winners = elected();
    if (!ROLES.includes(next) || (winners[next] && winners[next] !== device) || (state && !state.group.includes(next))) return;
    role = next; pending = null;
    sendPeer(); save(); show(); checkFinished();
  }

  function requestStart() {
    const winners = elected();
    if (state || winners[role] !== device || Object.keys(winners).length < 3) return;
    if (leader(winners) === device) start(winners);
    else { lastStart = clock(); send('start'); }
  }

  function submit(answer) {
    const winners = elected();
    if (pending || !state || Object.hasOwn(state.accepted, role) || winners[role] !== device || !navigator.onLine || !vaultGroupPresent(state, Object.keys(winners))) return;
    const attempt = { mission: state.mission, id: Math.max(Date.now(), (state.receipt[role]?.id ?? 0) + 1), answer };
    if (leader(winners) === device) apply(role, attempt, winners);
    else { pending = { attempt, sent: clock() }; send('attempt', { attempt }); show(); }
  }

  function heartbeat() {
    if (!room || !wire || !navigator.onLine) return;
    const now = clock();
    if (finishAt && now - finishAt > 16000) {
      ++versionToken;
      wire.close();
      wire = null;
      return;
    }
    for (const [key, peer] of peers) if (now - peer.seen > 3 * ALIVE) peers.delete(key);
    if (now - lastPeer > 1750) sendPeer();
    const winners = elected();
    const host = leader(winners);
    if (host === device && now - lastState > 2000) sendState();
    if (lastStart && !state && now - lastStart > 1200) {
      if (now - lastStart < 1600) { if (host === device) start(winners); else send('start'); }
      lastStart = 0;
    }
    if (pending && now - pending.sent > 980 && vaultGroupPresent(state, Object.keys(winners))) {
      pending.sent = now;
      if (host === device) apply(role, pending.attempt, winners); else send('attempt', { attempt: pending.attempt });
    }
    show();
  }

  const timer = setInterval(heartbeat, 250);
  window.addEventListener('offline', () => { peers.clear(); connection = 'offline'; show(); });
  window.addEventListener('online', () => { if (room && !finishAt) { openWire(); show(); } });
  window.addEventListener('pagehide', () => { save(); send('leave'); });
  window.addEventListener('pageshow', () => { if (room) sendPeer(); });
  return {
    join, leave, choose, submit, requestStart,
    restore() {
      try {
        const old = JSON.parse(read(ROOM_KEY));
        if (old?.mode === 'room') return join(old.room, old);
      } catch { /* stale cache */ }
      return false;
    },
    redraw: show,
    close() { clearInterval(timer); if (room) leave(); },
  };
}
