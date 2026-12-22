// Pure state for the multi-phone vault campaign. Transport and UI are separate.
export const CAMPAIGN = 2;
export const ROLES = Object.freeze(['A', 'B', 'C', 'D']);
export const MISSION_COUNT = 9;

export function normalizeGroup(group) {
  if (!Array.isArray(group)) return [];
  return ROLES.filter(role => group.includes(role));
}

export function vaultPartners(group, role) {
  const ordered = normalizeGroup(group);
  const i = ordered.indexOf(role);
  if (ordered.length < 3 || i < 0) return null;
  return {
    clueFrom: ordered[(i + ordered.length - 1) % ordered.length],
    clueFor: ordered[(i + 1) % ordered.length],
  };
}

export function createCampaign(group, seed) {
  const roles = normalizeGroup(group);
  if (roles.length < 3 || !Number.isSafeInteger(seed) || seed < 0) return null;
  return { version: CAMPAIGN, seed, group: roles, mission: 0, revision: 0, accepted: {}, receipt: {} };
}

export function isCampaign(state) {
  if (!state || state.version !== CAMPAIGN || !Number.isSafeInteger(state.seed) || state.seed < 0) return false;
  const group = normalizeGroup(state.group);
  return group.length >= 3 && group.every((role, i) => state.group[i] === role) && group.length === state.group.length &&
    Number.isInteger(state.mission) && state.mission >= 0 && state.mission <= MISSION_COUNT &&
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
  if (!isCampaign(state) || !vaultGroupPresent(state, liveRoles) || state.mission === MISSION_COUNT ||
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
