// Pure state for the multi-phone vault campaign. Transport and UI are separate.
export const CAMPAIGN = 4;
export const LEGACY_CAMPAIGN = 3;
export const ROLES = Object.freeze(Array.from('ABCDEFGHIJKLMNOPQRST'));
export const SHORT_MISSIONS = Object.freeze([0, 1, 4, 8]);
export const MISSION_COUNT = SHORT_MISSIONS.length;
export const missionCount = (version = CAMPAIGN) => version === LEGACY_CAMPAIGN ? 9 : MISSION_COUNT;
export const MIN_TERMINALS = 2;
export const MAX_TERMINALS = ROLES.length;
const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const ROOM_SIZES = ROOM_ALPHABET.slice(0, MAX_TERMINALS - MIN_TERMINALS + 1);

// The first letter carries the chosen size. Four independent letters keep
// room codes as varied per group size as their predecessor was overall.
export function roomCapacity(code) {
  if (typeof code !== 'string' || code.length !== 5 || [...code].some(letter => !ROOM_ALPHABET.includes(letter))) return 0;
  const capacity = ROOM_SIZES.indexOf(code[0]);
  return capacity < 0 ? 0 : MIN_TERMINALS + capacity;
}

export function makeRoomCode(size, random) {
  if (!Number.isInteger(size) || size < MIN_TERMINALS || size > MAX_TERMINALS || random?.length !== 4) return '';
  const suffix = Array.from(random, value => ROOM_ALPHABET[value % ROOM_ALPHABET.length]).join('');
  return ROOM_SIZES[size - MIN_TERMINALS] + suffix;
}

export function normalizeGroup(group) {
  if (!Array.isArray(group)) return [];
  return ROLES.filter(role => group.includes(role));
}

export function vaultPartners(group, role) {
  const ordered = normalizeGroup(group);
  const i = ordered.indexOf(role);
  if (ordered.length < MIN_TERMINALS || i < 0) return null;
  return {
    clueFrom: ordered[(i + ordered.length - 1) % ordered.length],
    clueFor: ordered[(i + 1) % ordered.length],
  };
}

export function createCampaign(group, seed, version = CAMPAIGN) {
  const roles = normalizeGroup(group);
  if (roles.length < MIN_TERMINALS || !Number.isSafeInteger(seed) || seed < 0) return null;
  return { version, seed, group: roles, mission: 0, revision: 0, accepted: {}, receipt: {} };
}

export function isCampaign(state) {
  if (!state || ![CAMPAIGN, LEGACY_CAMPAIGN].includes(state.version) || !Number.isSafeInteger(state.seed) || state.seed < 0) return false;
  const group = normalizeGroup(state.group);
  return group.length >= MIN_TERMINALS && group.every((role, i) => state.group[i] === role) && group.length === state.group.length &&
    Number.isInteger(state.mission) && state.mission >= 0 && state.mission <= missionCount(state.version) &&
    Number.isSafeInteger(state.revision) && state.revision >= 0 &&
    !!state.accepted && typeof state.accepted === 'object' && !Array.isArray(state.accepted) &&
    !!state.receipt && typeof state.receipt === 'object' && !Array.isArray(state.receipt);
}

export function vaultGroupPresent(state, activeRoles) {
  const current = normalizeGroup(activeRoles);
  return isCampaign(state) && state.group.every(role => current.includes(role));
}

// `senderRole` is derived by the transport from the elected device for the role,
// never from the body of an incoming submission. `check` is mission-specific.
export function applyAttempt(state, { senderRole, attempt, liveRoles }, check) {
  if (!isCampaign(state) || !vaultGroupPresent(state, liveRoles) || state.mission === missionCount(state.version) ||
      !state.group.includes(senderRole) || Object.hasOwn(state.accepted, senderRole) ||
      !attempt || attempt.mission !== state.mission || !Number.isSafeInteger(attempt.id) || attempt.id < 1 ||
      attempt.id <= (state.receipt[senderRole]?.id ?? 0) || typeof check !== 'function') return state;

  const result = check(state, senderRole, attempt.answer);
  // The checker can return false, or a compact normalized accepted answer for
  // public board rendering. It never copies arbitrary submitted data into room state.
  const accepted = result === false ? state.accepted : { ...state.accepted, [senderRole]: result };
  const receipt = { ...state.receipt, [senderRole]: { id: attempt.id, ok: result !== false } };
  const revision = state.revision + 1;
  if (!state.group.every(role => Object.hasOwn(accepted, role))) return { ...state, revision, accepted, receipt };
  return { ...state, mission: state.mission + 1, revision, accepted: {}, receipt: {} };
}
