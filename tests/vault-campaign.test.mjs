import assert from 'node:assert/strict';
import test from 'node:test';
import { applyAttempt, createCampaign, MISSION_COUNT, ROLES, vaultPartners } from '../js/vault-campaign-state.js';
import { checkMission, configFor, missionFor, roleBrief } from '../js/vault-campaign-missions.js';

const groups = [ROLES, ...ROLES.map((_, i) => ROLES.filter((_, j) => j !== i))];
const submit = (state, senderRole, id, answer, liveRoles = state.group) =>
  applyAttempt(state, { senderRole, attempt: { mission: state.mission, id, answer }, liveRoles }, checkMission);

test('nine distinct missions with two procedural hints and peer-only handoffs', () => {
  const unique = new Set();
  for (let mission = 0; mission < MISSION_COUNT; mission++) {
    const card = missionFor(mission);
    assert.equal(card.hints.length, 2);
    assert.equal(card.cases.length, 4);
    unique.add(card.type);
    for (const group of groups) for (let seed = 0; seed < 4; seed++) {
      const state = { ...createCampaign(group, seed), mission };
      for (const role of group) {
        const { clueFrom, clueFor } = vaultPartners(group, role);
        assert.notEqual(clueFrom, role);
        assert.notEqual(clueFor, role);
        const brief = roleBrief(state, role);
        assert.equal(brief.peerText, configFor(state, clueFor)[1]);
        assert.notEqual(brief.peerText, configFor(state, role)[1]);
      }
    }
  }
  assert.equal(unique.size, 9);
});

test('every 3- and 4-role group and seed can complete all nine locks cooperatively', () => {
  for (const group of groups) for (let seed = 0; seed < 4; seed++) {
    let state = createCampaign(group, seed);
    for (let i = 0; i < MISSION_COUNT; i++) {
      assert.equal(state.mission, i);
      for (const role of group) {
        const expected = configFor(state, role)[0];
        const answer = i === 8 ? expected.find(slot => !Object.values(state.accepted).includes(slot)) : expected;
        const before = state;
        assert.equal(submit(state, role, 1, answer, group.slice(1)), before);
        state = submit(state, role, 1, answer);
        assert.notEqual(state, before);
        if (role !== group.at(-1)) assert.equal(state.mission, i);
      }
    }
    assert.equal(state.mission, MISSION_COUNT);
    assert.equal(submit(state, group[0], 2, 'repeat'), state);
  }
});

test('rejects malformed, unauthorized, stale and duplicate attempts without losing accepted work', () => {
  const group = ['A', 'B', 'D'];
  let state = createCampaign(group, 0);
  assert.equal(createCampaign(['A', 'D'], 0), null);
  assert.equal(submit(state, 'C', 1, 'ג1'), state);
  state = submit(state, 'A', 1, 'wrong');
  assert.deepEqual(state.receipt.A, { id: 1, ok: false });
  assert.equal(submit(state, 'A', 1, 'ב2'), state);
  state = submit(state, 'A', 2, 'ב2');
  assert.equal(state.accepted.A, true);
  assert.equal(submit(state, 'A', 3, 'wrong'), state);
  assert.equal(applyAttempt(state, { senderRole: 'B', attempt: { mission: -1, id: 2, answer: 'א3' }, liveRoles: group }, checkMission), state);
  assert.equal(submit(state, 'B', 2, 'א3', ['B', 'C', 'D']), state);
  state = submit(state, 'B', 2, 'א3');
  state = submit(state, 'D', 1, 'ב3');
  assert.equal(state.mission, 1);
  assert.deepEqual(state.accepted, {});
});

test('shift board rejects a double booking and still leaves another option', () => {
  let state = { ...createCampaign(ROLES, 0), mission: 8 };
  state = submit(state, 'A', 1, '13:00');
  state = submit(state, 'B', 1, '13:00');
  assert.deepEqual(state.accepted, { A: '13:00' });
  assert.equal(state.receipt.B.ok, false);
  state = submit(state, 'B', 2, '14:00');
  assert.deepEqual(state.accepted, { A: '13:00', B: '14:00' });
});
