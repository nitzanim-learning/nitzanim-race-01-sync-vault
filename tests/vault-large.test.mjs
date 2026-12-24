import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';
import * as state from '../js/vault-campaign-state.js';
import * as missions from '../js/vault-campaign-missions.js';

const source = (await readFile(new URL('../js/vault-campaign-room.js',import.meta.url),'utf8'))
  .replace(/^import .*;\n/gm,'').replace('export function createVaultRoom','function createVaultRoom');
function virtualRoom(size) {
  let now=10000;
  const clients=[];
  const roomCode=state.makeRoomCode(size,[0,1,2,3]);
  let messages=[];
  const ticks=[];
  const make = (role, restored) => {
    const storage = new Map([['nitzanim_v1_vault_device',`terminal-${role}`]]);
    if(restored)storage.set('nitzanim_v1_station01_room_resume',JSON.stringify({mode:'room',room:roomCode,role,campaign:3,state:restored}));
    const target = new EventTarget();
    const client={ role, completed:0, snapshot:null };
    const sandbox=vm.createContext({ ...state, ...missions, crypto:webcrypto, performance:{timeOrigin:0,now:()=>now},
      navigator:{onLine:true}, window:target, sessionStorage:{getItem:key=>storage.get(key),setItem:(k,v)=>storage.set(k,v),removeItem:key=>storage.delete(key)},
      setInterval:fn=>{ticks.push(fn);return ticks.length;},clearInterval(){},setTimeout,clearTimeout });
    vm.runInContext(source,sandbox);
    client.room=sandbox.createVaultRoom({connect(_code,receive,status,version){client.version=version;client.receive=receive;queueMicrotask(()=>status('online'));return {send:payload=>messages.push({payload,from:client}),close(){}};},
      draw(snapshot){client.snapshot=snapshot;},completed(){client.completed++;}});
    clients.push(client);
    if(restored)assert.equal(client.room.restore(),true);
    else client.room.join(roomCode);
    return client;
  };
  const deliver = (drop = () => false) => {
    let limit=25000;
    while(messages.length&&limit--) {
      const {payload,from}=messages.shift();
      for(const device of clients) if(device!==from&&device.version===from.version&&!drop(payload,device)) device.receive(JSON.parse(JSON.stringify(payload)));
    }
    assert.ok(limit>0,'room messages settle');
  };
  const advance=ms=>{now+=ms;for(const tick of ticks) tick();deliver();};
  return { make, clients, deliver, advance };
}
for (const size of [2,8,16,20]) {
  test(`${size} simulated terminal runtimes cooperate and stay in sync through all four locks`, async () => {
    const {make,clients,deliver,advance}=virtualRoom(size);
    for (const role of state.ROLES.slice(0,size-1)) { make(role).room.choose(role); deliver(); advance(600); }
    clients[0].room.requestStart(); deliver();
    assert.equal(clients[0].snapshot.state,null,'cannot start before every seat is filled');
    const last=state.ROLES[size-1]; make(last).room.choose(last); deliver(); advance(1800);
    clients[1].room.requestStart();deliver();
    assert.equal(clients[0].snapshot.state.mission,0);
    for(let n=0;n<state.MISSION_COUNT;n++) {
      if(n===1||n===state.MISSION_COUNT-1) {
        const requesting=clients.at(-1);
        const pending=requesting.room.requestAssist(n);
        deliver(); assert.equal(await pending,true);
        assert.equal(requesting.room.requestAssist(n),false,'cannot skip a stale stage twice');
      } else {
        for (const c of clients) {
          const current=c.snapshot.state;
          assert.equal(current.mission,n);
          const choice=missions.configFor(current,c.role)[0];
          c.room.submit(choice); deliver();
        }
      }
      for(const c of clients) assert.equal(c.snapshot.state.mission,n+1);
    }
    for(const c of clients) assert.equal(c.completed,1);
  });
}

test('resumed v3 room keeps its last shared lock and stays isolated from new v4 rooms', () => {
  const {make,clients,deliver,advance}=virtualRoom(2);
  const group=['A','B'];
  const nine={...state.createCampaign(group,4,3),mission:8,revision:20,accepted:{A:'08:00'}};
  const a=make('A',nine), b=make('B',nine), fresh=make('A');
  fresh.room.choose('A');deliver();advance(1800);
  assert.equal(a.version,3);assert.equal(b.version,3);assert.equal(fresh.version,4);
  assert.equal(a.snapshot.state.mission,8);
  assert.deepEqual({...b.snapshot.state.accepted},{A:'08:00'});
  assert.equal(fresh.snapshot.state,null);
  b.room.submit(missions.configFor(b.snapshot.state,'B')[0].find(slot=>slot!=='08:00'));deliver();
  assert.equal(a.snapshot.state.mission,9);
  assert.equal(a.completed,1);assert.equal(b.completed,1);assert.equal(fresh.completed,0);
  assert.equal(clients.length,3);
});
