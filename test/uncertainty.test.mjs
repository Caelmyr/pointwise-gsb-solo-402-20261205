import assert from 'node:assert/strict';
import test from 'node:test';
import {
  Frac, CARGO_IDS, FIELD_SLOTS, FIELD_CARDS, FIELD_TOTAL_FIRST_ISSUE, FIELD_TOTAL_AMENDED,
  fieldScenario, feasibleVertices, cargoInFeasibleSet, reactionsFor, certifyGeometry,
  rankPlans, witnessText,
} from '../src/scalecard.mjs';
import { beamReaction } from '../src/reaction.mjs';
import { replay, fit, shift } from '../src/route.mjs';

const f = v => Frac.parse(v);
const key = w => w.map(x => x.toString()).join('|');
const vertexKeys = sc => new Set(feasibleVertices(sc).map(key));
const checkOf = (cert, kind, foot) => cert.checks.find(c => c.kind === kind && c.foot === foot);

test('scalecard | exact rationals parse decimals and fractions without drift', () => {
  assert.equal(f('2.75').toString(), '11/4');
  assert.equal(f('0.125').toString(), '1/8');
  assert.equal(f('-1/8').toString(), '-1/8');
  assert.equal(f('3').add(f('1/4')).toString(), '13/4');
  assert.equal(f('49/8').sub(f('6')).toString(), '1/8');
  assert.equal(f('13/4').cmp(f('3.25')), 0);
  assert.equal(f('11/4').mul(f('1/2')).toString(), '11/8');
});

test('scalecard | canonical field cards encode opposite-directed glass/coil uncertainty', () => {
  const sc = fieldScenario();
  assert.deepEqual(FIELD_SLOTS, { glass: 3, coil: 6, token: 8 });
  assert.deepEqual(sc.feet, { P: 4 });
  assert.equal(sc.ratings.P, 6);
  assert.equal(sc.ratings.Q, 6);
  assert.equal(sc.ratings.J, 4);
  assert.deepEqual(sc.cards.glass.map(x => x.toString()), ['11/4', '3']);   // band extends DOWN
  assert.deepEqual(sc.cards.coil.map(x => x.toString()), ['2', '9/4']);     // band extends UP
  assert.deepEqual(sc.cards.token.map(x => x.toString()), ['3/4', '5/4']);
  assert.deepEqual(sc.total.map(x => x.toString()), ['23/4', '49/8']);
  assert.deepEqual(FIELD_TOTAL_FIRST_ISSUE.map(x => x.toString()), ['11/2', '13/2']);
});

test('scalecard | amended total card cuts the independent-extreme corner out of F', () => {
  const first = fieldScenario(FIELD_TOTAL_FIRST_ISSUE);
  const amended = fieldScenario(FIELD_TOTAL_AMENDED);
  const naiveCorner = [f('11/4'), f('9/4'), f('5/4')]; // glass low, coil high, token high
  assert.equal(naiveCorner[0].add(naiveCorner[1]).add(naiveCorner[2]).toString(), '25/4');
  assert.equal(cargoInFeasibleSet(naiveCorner, first), true);
  assert.equal(cargoInFeasibleSet(naiveCorner, amended), false); // 25/4 = 50/8 > 49/8
  assert.equal(feasibleVertices(first).length, 8);   // plain item box
  assert.equal(feasibleVertices(amended).length, 10); // total slab adds two clipped vertices
  const keys = vertexKeys(amended);
  for (const w of feasibleVertices(amended)) {
    assert.ok(cargoInFeasibleSet(w, amended), `vertex ${witnessText(w)} must satisfy every card`);
  }
  // The genuinely existing worst group that replaces the forbidden corner.
  const realWorst = [f('11/4'), f('17/8'), f('5/4')];
  assert.equal(cargoInFeasibleSet(realWorst, amended), true);
  assert.ok(keys.has(key(realWorst)), 'amended worst group must be a polytope vertex');
  assert.equal(realWorst[0].add(realWorst[1]).add(realWorst[2]).toString(), '49/8');
});

test('scalecard | P4+J6 is robustly signable with exact margins and real witnesses', () => {
  const sc = fieldScenario();
  const cert = certifyGeometry(sc, { slots: sc.slots, feet: { P: 4, J: 6 } });
  assert.equal(cert.feasibleSet, true);
  assert.equal(cert.vertexCount, 10);
  assert.equal(cert.ok, true);
  assert.equal(cert.tightestMargin.toString(), '3/4');

  const pPull = checkOf(cert, 'no-pull', 'P');
  const pOver = checkOf(cert, 'overload', 'P');
  const jPull = checkOf(cert, 'no-pull', 'J');
  const jOver = checkOf(cert, 'overload', 'J');
  assert.equal(pPull.passed, true);
  assert.equal(pPull.margin.toString(), '23/8');
  assert.deepEqual(pPull.worst.witness.map(x => x.toString()), ['11/4', '2', '5/4']);
  assert.equal(pOver.passed, true);
  assert.equal(pOver.margin.toString(), '9/4');
  assert.deepEqual(pOver.worst.witness.map(x => x.toString()), ['3', '2', '3/4']);
  assert.equal(jPull.passed, true);
  assert.equal(jPull.margin.toString(), '2');
  assert.deepEqual(jPull.worst.witness.map(x => x.toString()), ['3', '2', '3/4']);
  assert.equal(jOver.passed, true);
  assert.equal(jOver.margin.toString(), '3/4'); // binding acceptance margin
  assert.equal(jOver.worst.value.toString(), '13/4');
  assert.deepEqual(jOver.worst.witness.map(x => x.toString()), ['11/4', '17/8', '5/4']);

  // Every cited worst group is a real vertex of the card intersection.
  const keys = vertexKeys(sc);
  for (const c of cert.checks) {
    if (c.worst) assert.ok(keys.has(key(c.worst.witness)), `${c.kind} witness is not feasible`);
  }
});

test('scalecard | P4 alone is robustly rejected on torque and total rating', () => {
  const sc = fieldScenario();
  const cert = certifyGeometry(sc, { slots: sc.slots, feet: { P: 4 } });
  assert.equal(cert.ok, false);
  const torque = checkOf(cert, 'single-torque', 'P');
  const total = checkOf(cert, 'single-total', 'P');
  const over = checkOf(cert, 'overload', 'P');
  assert.equal(torque.passed, false);
  assert.equal(torque.worst.value.toString(), '13/2'); // max |moment| about socket 4
  assert.equal(torque.margin.toString(), '-9/2');      // 2 - 13/2
  assert.deepEqual(torque.worst.witness.map(x => x.toString()), ['11/4', '17/8', '5/4']);
  assert.equal(total.passed, false);
  assert.equal(total.worst.value.toString(), '49/8'); // 6 + 1/8 over P rating 6
  assert.equal(total.margin.toString(), '-1/8');
  assert.equal(over.passed, false);
  // Even the KINDest moment over F is 4 > 2: P4 torque fails for every group.
  assert.equal(cert.envelopes.moment.min.value.toString(), '4');
  assert.deepEqual(cert.envelopes.moment.min.witness.map(x => x.toString()), ['3', '2', '3/4']);
});

test('scalecard | fitting Q at 5 is not robust under these cards (pull + overload)', () => {
  const sc = fieldScenario();
  const cert = certifyGeometry(sc, { slots: sc.slots, feet: { P: 4, Q: 5 } });
  assert.equal(cert.ok, false);
  const pPull = checkOf(cert, 'no-pull', 'P');
  const qOver = checkOf(cert, 'overload', 'Q');
  assert.equal(pPull.passed, false);
  assert.equal(pPull.worst.value.toString(), '-3/8'); // P would pull downward
  assert.deepEqual(pPull.worst.witness.map(x => x.toString()), ['11/4', '17/8', '5/4']);
  assert.equal(qOver.passed, false);
  assert.equal(qOver.worst.value.toString(), '13/2'); // Q rating 6 exceeded by 1/2
  assert.equal(qOver.margin.toString(), '-1/2');
});

test('scalecard | under the first-issue total card the naive corner is the J worst case', () => {
  const sc0 = fieldScenario(FIELD_TOTAL_FIRST_ISSUE);
  const cert = certifyGeometry(sc0, { slots: sc0.slots, feet: { P: 4, J: 6 } });
  assert.equal(cert.ok, true);
  const jOver = checkOf(cert, 'overload', 'J');
  assert.equal(jOver.worst.value.toString(), '27/8');
  assert.equal(jOver.margin.toString(), '5/8');
  assert.deepEqual(jOver.worst.witness.map(x => x.toString()), ['11/4', '9/4', '5/4']);
});

test('scalecard | an empty card intersection is reported instead of a fake proof', () => {
  const sc = fieldScenario([f('9'), f('10')]); // impossible against item box max 13/2
  const cert = certifyGeometry(sc, { slots: sc.slots, feet: { P: 4, J: 6 } });
  assert.equal(cert.feasibleSet, false);
  assert.equal(cert.ok, false);
  assert.match(cert.checks[0].message, /交集为空/);
});

test('scalecard | one-move ranking signs exactly fit-J and never touches glass', () => {
  const ranked = rankPlans(fieldScenario());
  const signable = ranked.filter(p => p.cert.ok);
  assert.equal(signable.length, 1);
  const winner = ranked[0];
  assert.equal(winner.id, 'fit-J');
  assert.equal(winner.glassTouches, 0);
  assert.deepEqual(winner.action, { type: 'fit', id: 'J' });
  assert.deepEqual(winner.feet, { P: 4, J: 6 });
  assert.equal(winner.cert.tightestMargin.toString(), '3/4');

  const glassLeft = ranked.find(p => p.id === 'slide-glass-left');
  assert.equal(glassLeft.glassTouches, 1);
  assert.equal(glassLeft.cert.ok, false); // nominal torque 2 is only a zero-margin point
  assert.equal(ranked.find(p => p.id === 'keep-p4').cert.ok, false);
  assert.equal(ranked.find(p => p.id === 'fit-Q').cert.ok, false);
  // The plan space contains exactly the legal one-action set.
  assert.deepEqual(ranked.map(p => p.id).sort(), [
    'fit-J', 'fit-Q', 'keep-p4',
    'slide-coil-left', 'slide-coil-right', 'slide-glass-left', 'slide-glass-right', 'slide-token-left',
  ].sort());
});

test('scalecard | nominal slice agrees with the deterministic workshop reactions', () => {
  const nominal = { glass: f('3'), coil: f('2'), token: f('1') };
  const atJ = reactionsFor(nominal, FIELD_SLOTS, { P: 4, J: 6 });
  assert.equal(atJ.reactions.P.toString(), '7/2');
  assert.equal(atJ.reactions.J.toString(), '5/2');
  assert.equal(atJ.moment.toString(), '5');
  const atP = reactionsFor(nominal, FIELD_SLOTS, { P: 4 });
  assert.equal(atP.reactions.P.toString(), '6');
  assert.equal(atP.moment.toString(), '5');

  const exactJ = beamReaction({ glass: 3, coil: 6, token: 8 }, { P: 4, J: 6 });
  assert.deepEqual(exactJ.reactions.P, { numerator: 7, denominator: 2 });
  assert.deepEqual(exactJ.reactions.J, { numerator: 5, denominator: 2 });
  assert.deepEqual(exactJ.issues, []);
  const exactP = beamReaction({ glass: 3, coil: 6, token: 8 }, { P: 4 });
  assert.equal(exactP.moment, 5);
  assert.equal(exactP.issues.length, 1);
  assert.match(exactP.issues[0], /torque 5, beyond ±2/);
});

test('scalecard | the certified geometry is reachable through the real app command pipeline', () => {
  const end = replay([fit('J'), shift('glass', 1), shift('coil', 1)]);
  assert.deepEqual(end.cargo, { glass: 3, coil: 6, token: 8 });
  assert.deepEqual(end.feet, { P: 4, J: 6 });
  assert.equal(end.history.length, 3);
  assert.deepEqual(end.reaction.reactions.P, { numerator: 7, denominator: 2 });
  assert.deepEqual(end.reaction.reactions.J, { numerator: 5, denominator: 2 });
});

test('scalecard | generic symmetric cards also yield exact coupled extrema', () => {
  const sc = fieldScenario(
    [f('47/8'), f('49/8')],
    { glass: [f('11/4'), f('13/4')], coil: [f('7/4'), f('9/4')], token: [f('3/4'), f('5/4')] },
  );
  assert.equal(feasibleVertices(sc).length, 12);
  const cert = certifyGeometry(sc, { slots: sc.slots, feet: { P: 4, J: 6 } });
  assert.equal(cert.ok, true);
  const jOver = checkOf(cert, 'overload', 'J');
  assert.equal(jOver.worst.value.toString(), '13/4');
  assert.deepEqual(jOver.worst.witness.map(x => x.toString()), ['11/4', '17/8', '5/4']);
});

test('scalecard | cargo ids stay the three named loads', () => {
  assert.deepEqual(CARGO_IDS, ['glass', 'coil', 'token']);
});
