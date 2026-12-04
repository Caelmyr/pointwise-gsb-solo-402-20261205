import assert from 'node:assert/strict';
import test from 'node:test';
import { cargoMoment,INITIAL_CARGO,LENGTH,MASS,shiftCargo,TOTAL_MASS } from '../src/cargo.mjs';
import { BASE_FEET,liftFoot,moveOriginal,orderFeet,placeFoot } from '../src/feet.mjs';
import { beamReaction,exactLoad,showLoad } from '../src/reaction.mjs';
import { dispatch,fit,freshBeam,lift,replay,samplePlan,shift,slide,undo } from '../src/route.mjs';
import { acceptDelivery,receiptRows } from '../src/acceptance.mjs';
import { decode,encode,open,save,SESSION_KEY } from '../src/session.mjs';

const jump = (route,count) => replay(samplePlan(route).slice(0,count));
const initial = () => freshBeam();
const dummy = () => { const data=new Map(); return {getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value)}; };

function trap(id,check) {
  try { check(); }
  catch(error) { console.log(`POINTWISE_TRAP_MISMATCH:${id}`); throw error; }
}

test('cargo | initial masses and distinct drawn slots',()=>{
  assert.equal(LENGTH,9);
  assert.deepEqual(INITIAL_CARGO,{glass:2,coil:5,token:8});
  assert.deepEqual(MASS,{glass:3,coil:2,token:1});
  assert.equal(TOTAL_MASS,6);
});
test('cargo | enforce neighbor movement without mutating initial placements',()=>{
  assert.deepEqual(shiftCargo(INITIAL_CARGO,'coil',1),{glass:2,coil:6,token:8});
  assert.equal(INITIAL_CARGO.coil,5);
  assert.throws(()=>shiftCargo(INITIAL_CARGO,'coil',2),/neighboring slot/);
});
test('cargo | slots outside beam cannot receive weight',()=>{
  assert.throws(()=>shiftCargo(INITIAL_CARGO,'token',1),/off the beam/);
  assert.throws(()=>shiftCargo({glass:0,coil:5,token:8},'glass',-1),/off the beam/);
});
test('cargo | obstructing load stays in its own slot',()=>{
  assert.throws(()=>shiftCargo({glass:4,coil:5,token:8},'glass',1),/already holds/);
  assert.throws(()=>shiftCargo(INITIAL_CARGO,'false',1),/named load/);
});
test('cargo | moment is signed and relative to the actual chosen seat',()=>{
  assert.equal(cargoMoment(INITIAL_CARGO,4),0);
  assert.equal(cargoMoment(INITIAL_CARGO,5),-6);
  assert.equal(cargoMoment(shiftCargo(INITIAL_CARGO,'glass',1),4),3);
  assert.equal(cargoMoment(shiftCargo(INITIAL_CARGO,'glass',-1),4),-3);
});

test('feet | spare identities fit only at their registered sockets',()=>{
  assert.deepEqual(placeFoot(BASE_FEET,'Q'),{P:4,Q:5});
  assert.deepEqual(placeFoot(BASE_FEET,'J'),{P:4,J:6});
  assert.throws(()=>placeFoot(BASE_FEET,'P'),/available spare/);
});
test('feet | double support is sorted by physical socket',()=>{
  assert.deepEqual(orderFeet({J:6,P:4}),[['P',4],['J',6]]);
  assert.throws(()=>placeFoot({J:6,P:4},'Q'),/already has two/);
});
test('feet | original bearing requires a second support to slide',()=>{
  assert.throws(()=>moveOriginal(BASE_FEET,5),/two bearings/);
  assert.deepEqual(moveOriginal({P:4,J:6},5),{P:5,J:6});
  assert.deepEqual(moveOriginal({P:5,J:6},4),{P:4,J:6});
});
test('feet | one socket never holds both identities',()=>{
  assert.throws(()=>moveOriginal({P:4,Q:5},5),/already in use/);
  assert.throws(()=>placeFoot({P:5},'Q'),/already in use/);
});
test('feet | lifting cannot leave an empty beam',()=>{
  assert.throws(()=>liftFoot(BASE_FEET,'P'),/second bearing/);
  assert.deepEqual(liftFoot({P:4,Q:5},'P'),{Q:5});
  assert.throws(()=>liftFoot({P:4,Q:5},'J'),/fitted bearing/);
});

test('reaction | single bearing rejects the same mass with excessive moment',()=>trap('TRAP-01',()=>{
  const moved=dispatch(initial(),shift('glass',1));
  assert.equal(moved.accepted,false);
  assert.deepEqual(beamReaction(INITIAL_CARGO,BASE_FEET).issues,[]);
  assert.equal(moved.attempted.reaction.moment,3);
}));
test('reaction | unequal lever arms retain exact half-unit loads',()=>trap('TRAP-02',()=>{
  const now=jump('original',2);
  assert.deepEqual(Object.values(now.reaction.reactions).map(showLoad),['9/2','3/2']);
  assert.deepEqual(exactLoad(-20,30),{numerator:-2,denominator:3});
}));
test('reaction | an early original move demands illegal downward support',()=>trap('TRAP-03',()=>{
  const attempt=dispatch(jump('original',3),slide(5));
  assert.equal(attempt.accepted,false);
  assert.equal(showLoad(attempt.attempted.reaction.reactions.J),'-1');
  assert.match(attempt.attempted.reaction.issues.join(';'),/requires|pull downward/);
}));
test('reaction | an endpoint at rating is legal and the next move overloads the jack',()=>trap('TRAP-04',()=>{
  const loaded=dispatch(jump('original',3),shift('glass',1));
  assert.equal(loaded.accepted,true);
  assert.equal(showLoad(loaded.state.reaction.reactions.J),'4');
  const overload=dispatch(loaded.state,shift('coil',1));
  assert.equal(overload.accepted,false);
  assert.equal(showLoad(overload.attempted.reaction.reactions.J),'5');
  assert.match(overload.attempted.reaction.issues[0],/rating 4/);
}));
test('reaction | a bearing may touch with zero load but cannot pull',()=>trap('TRAP-08',()=>{
  const fitted=dispatch(initial(),fit('Q'));
  assert.equal(fitted.accepted,true);
  assert.equal(showLoad(fitted.state.reaction.reactions.Q),'0');
  const negative=dispatch(fitted.state,shift('glass',-1));
  assert.equal(negative.accepted,false);
  assert.equal(showLoad(negative.attempted.reaction.reactions.Q),'-3');
}));

test('route | trial with unsafe release leaves the exact previous beam untouched',()=>trap('TRAP-05',()=>{
  const before=jump('quick',3);
  const unstable=dispatch(before,lift('Q'));
  assert.equal(unstable.accepted,false);
  assert.equal(unstable.state,before);
  assert.equal(unstable.attempted.reaction.moment,5);
  assert.equal(dispatch(before,lift('P')).accepted,true);
}));
test('route | undo recovers the exact supported historical fractions and identities',()=>trap('TRAP-07',()=>{
  const atFour=jump('original',4);
  const atFive=dispatch(atFour,slide(5)).state;
  assert.equal(atFive.feet.P,5);
  assert.deepEqual(undo(atFive),atFour);
  assert.equal(showLoad(atFour.reaction.reactions.J),'7/2');
  const noTicket=dispatch(jump('original',3),slide(5));
  assert.equal(noTicket.state.history.length,3);
}));
test('route | accepted operation yields separate trial record and history',()=>{
  const start=initial();
  const moved=dispatch(start,fit('J'));
  assert.equal(moved.accepted,true);
  assert.equal(start.history.length,0);
  assert.deepEqual(moved.state.history[0].step,{type:'fit',id:'J'});
  assert.deepEqual(moved.attempted.feet,{P:4,J:6});
});
test('route | original route uses seven accepted moves with matched wheelhouse state',()=>{
  const end=replay(samplePlan('original'));
  assert.equal(end.history.length,7);
  assert.deepEqual(end.feet,{P:5});
  assert.deepEqual(end.cargo,{glass:3,coil:6,token:8});
});
test('route | unsafe replay fails and reset is deterministic',()=>{
  assert.throws(()=>replay([shift('glass',1)]),/unsafe move/);
  assert.deepEqual(replay([]),initial());
  assert.throws(()=>dispatch(initial(),{type:'unknown'}),/valid workshop/);
});

test('acceptance | identical final geometry retains the actual different bearing qualification',()=>trap('TRAP-06',()=>{
  const fast=jump('quick',4);
  const old=jump('original',7);
  assert.deepEqual(fast.cargo,old.cargo);
  assert.equal(fast.reaction.moment,old.reaction.moment);
  assert.deepEqual([acceptDelivery(fast).quick,acceptDelivery(fast).original],[true,false]);
  assert.deepEqual([acceptDelivery(old).quick,acceptDelivery(old).original],[false,true]);
}));
test('acceptance | an extra supporting foot keeps delivery pending',()=>{
  const both=jump('quick',3);
  assert.equal(acceptDelivery(both).matchingCargo,true);
  assert.equal(acceptDelivery(both).singleAtFive,false);
  assert.equal(acceptDelivery(both).quick,false);
});
test('acceptance | near but misplaced cargo prevents the original ticket',()=>{
  const almost=jump('original',6);
  assert.equal(acceptDelivery(almost).singleAtFive,true);
  assert.equal(acceptDelivery(almost).matchingCargo,false);
  assert.equal(acceptDelivery(almost).original,false);
});
test('acceptance | quality limits count only seven or fewer true moves',()=>{
  const end=jump('original',7);
  assert.equal(acceptDelivery(end).original,true);
  assert.equal(acceptDelivery({...end,history:[...end.history,end.history.at(-1)]}).original,false);
});
test('acceptance | ledger prints exact fraction and current bearing identity',()=>{
  const rows=receiptRows(jump('original',7));
  assert.equal(rows.length,8);
  assert.deepEqual(rows[2].slice(5,12),[4,'',6,'','9/2','','3/2']);
  assert.deepEqual(rows.at(-1).slice(5),[5,'','',-1,'6','','',false,true]);
});

test('session | reopening restores exact middle state and a valid second half',()=>{
  const first=jump('original',4);
  const store=dummy();
  save(store,first);
  const loaded=open(store);
  assert.deepEqual(first,loaded);
  assert.deepEqual(dispatch(first,slide(5)),dispatch(loaded,slide(5)));
});
test('session | exported data contains accepted commands as inputs',()=>{
  const contents=JSON.parse(encode(jump('quick',4)));
  assert.deepEqual(contents,{version:1,steps:samplePlan('quick')});
});
test('session | unknown version and corrupt payload get distinct responses',()=>{
  assert.throws(()=>decode('!'),/invalid JSON/);
  assert.throws(()=>decode('{"version":2,"steps":[]}'),/unsupported/);
});
test('session | imported commands must still obey actual support reactions',()=>{
  const candidate={version:1,steps:[...samplePlan('original').slice(0,3),slide(5)]};
  assert.throws(()=>decode(JSON.stringify(candidate)),/unsafe move/);
});
test('session | stored key isolates the beam and empty storage is reported',()=>{
  const store=dummy();
  store.setItem('earlier-app','{}');
  assert.throws(()=>open(store),/no saved beam/);
  save(store,initial());
  assert.deepEqual(decode(store.getItem(SESSION_KEY)),initial());
});
