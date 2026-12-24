import assert from 'node:assert/strict';
import test from 'node:test';
import { applyAttempt, createCampaign, MISSION_COUNT, ROLES, makeRoomCode, roomCapacity, vaultPartners } from '../js/vault-campaign-state.js';
import { checkMission, configFor, missionFor, missionView, roleBrief } from '../js/vault-campaign-missions.js';

const groups = Array.from({length: 19}, (_, i) => ROLES.slice(0, i + 2));
const submit = (state, senderRole, id, answer, liveRoles = state.group) =>
  applyAttempt(state, { senderRole, attempt: { mission: state.mission, id, answer }, liveRoles }, checkMission);

test('four distinct missions with two procedural hints and peer-only handoffs', () => {
  const unique = new Set();
  for (let mission = 0; mission < MISSION_COUNT; mission++) {
    const card = missionFor(mission);
    assert.equal(card.hints.length, 2);
    if (card.type !== 'shared-board') assert.equal(card.cases.length, 4);
    unique.add(card.type);
    for (const group of groups) for (let seed = 0; seed < 4; seed++) {
      const state = { ...createCampaign(group, seed), mission };
      for (const role of group) {
        const { clueFrom, clueFor } = vaultPartners(group, role);
        assert.notEqual(clueFrom, role);
        assert.notEqual(clueFor, role);
        const brief = roleBrief(state, role);
        if (card.id === 'gear') {
          assert.equal(brief.peerText, '');
          assert.deepEqual(brief.peerImages.map(item => item.id), configFor(state, clueFor)[0]);
          assert.notDeepEqual(brief.peerImages.map(item => item.id), configFor(state, role)[0]);
        } else {
          assert.equal(brief.peerText, configFor(state, clueFor)[1]);
          assert.notEqual(brief.peerText, configFor(state, role)[1]);
        }
      }
    }
  }
  assert.equal(unique.size, MISSION_COUNT);
});

test('every room size from 2 to 20 and seed can complete all four locks cooperatively', () => {
  for (const group of groups) for (let seed = 0; seed < 4; seed++) {
    let state = createCampaign(group, seed);
    for (let i = 0; i < MISSION_COUNT; i++) {
      assert.equal(state.mission, i);
      for (const role of group) {
        const expected = configFor(state, role)[0];
        const answer = i === MISSION_COUNT - 1 ? expected.find(slot => !Object.values(state.accepted).includes(slot)) : expected;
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
  assert.equal(createCampaign(['A'], 0), null);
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
  let state = { ...createCampaign(ROLES, 0), mission: MISSION_COUNT - 1 };
  state = submit(state, 'A', 1, '13:00');
  state = submit(state, 'B', 1, '13:00');
  assert.deepEqual(state.accepted, { A: '13:00' });
  assert.equal(state.receipt.B.ok, false);
  state = submit(state, 'B', 2, '14:00');
  assert.deepEqual(state.accepted, { A: '13:00', B: '14:00' });
});

test('room codes retain room size with four variable letters', () => {
  for (let size=2; size<=20; size++) {
    const first=makeRoomCode(size, [1, 2, 3, 4]);
    const second=makeRoomCode(size, [4, 3, 2, 1]);
    assert.equal(roomCapacity(first), size);
    assert.equal(roomCapacity(second), size);
    assert.equal(first.length, 5);
    assert.notEqual(first, second);
  }
  assert.equal(roomCapacity('ABCD'),0);
  assert.equal(makeRoomCode(21,[0,0,0,0]),'');
});

test('20 terminals cannot get stuck on the handover board after any 19 valid claims', () => {
  let state = { ...createCampaign(ROLES, 44), mission: MISSION_COUNT - 1 };
  assert.equal(missionView(state).options.length,22);
  for (const role of [...ROLES].reverse()) {
    const acceptable = configFor(state, role)[0];
    assert.equal(acceptable.length,20);
    const choice = [...acceptable].reverse().find(value => !Object.values(state.accepted).includes(value));
    assert.ok(choice);
    state=submit(state,role,1,choice);
  }
  assert.equal(state.mission, MISSION_COUNT);
});

test('new rooms use only the four selected locks, while a saved v3 room remains playable', () => {
  const group=['A','B','C'];
  const current=createCampaign(group,0);
  assert.equal(current.version,4);
  assert.deepEqual(Array.from({length:MISSION_COUNT},(_,i)=>missionFor(i).id),['floor','gear','courier','handover']);
  assert.equal(missionFor(MISSION_COUNT),null);
  let old=createCampaign(group,0,3);
  for(let i=0;i<9;i++){
    const mission=missionFor(i,old.version);
    for(const role of group){
      const options=configFor(old,role)[0];
      const answer=mission.type==='shared-board'?options.find(x=>!Object.values(old.accepted).includes(x)):options;
      old=submit(old,role,1,answer);
    }
    assert.equal(old.mission,i+1);
  }
  assert.equal(old.version,3);
  assert.equal(submit(old,group[0],2,'extra'),old);
});
