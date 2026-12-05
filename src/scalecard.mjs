// Bearing Shift — robust sign-off under field scale uncertainty.
//
// The deterministic workshop engine (cargo.mjs / reaction.mjs) treats every
// mass as the exact MASS table value. This module adds the field-weighing
// layer required by the sign-off:
//
//   * every load carries a CLOSED scale interval [lo, hi];
//   * the total scale card constrains the SUM of the same cargo group to a
//     closed interval [Tlo, Thi];
//   * the feasible cargo set F is the intersection of the item boxes with
//     the total-sum slab. Independent box corners that violate the total card
//     are NOT members of F and can never be cited as worst cases;
//   * every reaction / torque is linear in the masses, so its extremum over
//     the compact polytope F is attained at a vertex. We enumerate every
//     vertex exactly with rational arithmetic and return the attaining cargo
//     group as a witness (it is always a real, card-consistent group).
//
// The module is dependency-free apart from the workshop's own seat/rating
// constants, so the same code runs under `node --test`, the CLI and the
// browser sign-off page.

import { RATING, SPARE_SOCKET, BASE_FEET } from './feet.mjs';
import { LENGTH } from './cargo.mjs';

export const CARGO_IDS = Object.freeze(['glass', 'coil', 'token']);
export const SINGLE_TORQUE_LIMIT = 2; // mirrors MAX_SINGLE_TORQUE in reaction.mjs

// ---------------------------------------------------------------------------
// Exact rationals (all card endpoints and reaction envelopes stay exact).
// ---------------------------------------------------------------------------

function gcd(a, b) {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a || 1;
}

export class Frac {
  constructor(n, d = 1) {
    if (!Number.isInteger(n) || !Number.isInteger(d)) {
      throw new Error(`Frac needs integer parts, got ${n}/${d}`);
    }
    if (d === 0) throw new Error('Frac denominator is zero');
    if (d < 0) { n = -n; d = -d; }
    const g = gcd(n, d);
    this.n = n / g;
    this.d = d / g;
    Object.freeze(this);
  }

  static of(value) {
    if (value instanceof Frac) return value;
    if (typeof value === 'bigint') return new Frac(Number(value), 1);
    if (typeof value === 'number') return Frac.parseDecimal(String(value));
    if (typeof value === 'string') return Frac.parse(value);
    if (value && typeof value.n === 'number' && typeof value.d === 'number') {
      return new Frac(value.n, value.d);
    }
    throw new Error(`Cannot make a Frac from ${String(value)}`);
  }

  // Exact parse of "3", "11/4", "-1/8", "2.75", "-0.125".
  static parse(text) {
    if (text instanceof Frac) return text;
    if (typeof text !== 'string') return Frac.of(text);
    const s = text.trim();
    if (!s) throw new Error('Empty rational');
    if (s.includes('/')) {
      const [a, b] = s.split('/');
      return new Frac(Number(a.trim()), Number(b.trim()));
    }
    return Frac.parseDecimal(s);
  }

  static parseDecimal(s) {
    const negative = s.startsWith('-');
    const body = negative ? s.replace(/^-/, '') : s;
    const [whole, frac = ''] = body.split('.');
    if (body.includes('.') && frac === '') throw new Error(`Bad decimal ${s}`);
    const digits = (whole || '0') + frac;
    const numerator = Number(digits) * (negative ? -1 : 1);
    const denominator = 10 ** frac.length;
    return new Frac(numerator, denominator);
  }

  add(o) { o = Frac.of(o); return new Frac(this.n * o.d + o.n * this.d, this.d * o.d); }
  sub(o) { o = Frac.of(o); return new Frac(this.n * o.d - o.n * this.d, this.d * o.d); }
  mul(o) { o = Frac.of(o); return new Frac(this.n * o.n, this.d * o.d); }
  div(o) { o = Frac.of(o); if (o.n === 0) throw new Error('Division by zero Frac'); return new Frac(this.n * o.d, this.d * o.n); }
  neg() { return new Frac(-this.n, this.d); }
  abs() { return this.n < 0 ? this.neg() : this; }
  cmp(o) { o = Frac.of(o); const lhs = this.n * o.d; const rhs = o.n * this.d; return lhs === rhs ? 0 : lhs < rhs ? -1 : 1; }
  eq(o) { return this.cmp(o) === 0; }
  lt(o) { return this.cmp(o) < 0; }
  le(o) { return this.cmp(o) <= 0; }
  gt(o) { return this.cmp(o) > 0; }
  ge(o) { return this.cmp(o) >= 0; }
  toNumber() { return this.n / this.d; }
  toString() { return this.d === 1 ? String(this.n) : `${this.n}/${this.d}`; }
  toJSON() { return { n: this.n, d: this.d, text: this.toString(), value: this.toNumber() }; }
}

Frac.ZERO = new Frac(0);
Frac.ONE = new Frac(1);

const fr = Frac.parse;
const fkey = v => v.toString();

// ---------------------------------------------------------------------------
// The canonical field cards for this sign-off (task gsb_solo_402_6).
//
// Positions are the designated original slots glass=3, coil=6, token=8.
// Glass and coil carry deliberately NON-CO-DIRECTIONAL uncertainty:
//   glass card certifies [11/4, 3]   -> its band extends DOWN from the
//                                       workshop reference mass 3;
//   coil  card certifies [2, 9/4]     -> its band extends UP from the
//                                       reference mass 2 (opposite direction);
//   token card is the ordinary closed band [3/4, 5/4] around 1.
// The first-issue total card is just the envelope of the item cards
// ([11/2, 13/2]); the AMENDED total card from weighing the same group on the
// total scale is [23/4, 49/8]. The solver accepts any card set, so the real
// endpoint cards can be substituted via the CLI / page / API.
// ---------------------------------------------------------------------------

export const FIELD_SLOTS = Object.freeze({ glass: 3, coil: 6, token: 8 });
export const FIELD_AS_BUILT_FEET = Object.freeze({ ...BASE_FEET }); // { P: 4 }

export const FIELD_CARDS = Object.freeze({
  glass: [fr('11/4'), fr('3')],
  coil: [fr('2'), fr('9/4')],
  token: [fr('3/4'), fr('5/4')],
});

export const FIELD_TOTAL_FIRST_ISSUE = Object.freeze([fr('11/2'), fr('13/2')]);
export const FIELD_TOTAL_AMENDED = Object.freeze([fr('23/4'), fr('49/8')]);

export const FIELD_CARD_META = Object.freeze({
  glass: { name: 'Glass scale card', reference: '3', direction: 'down', label: '玻璃秤卡 [11/4, 3]：相对标称 3 只向低侧展开 1/4' },
  coil: { name: 'Coil scale card', reference: '2', direction: 'up', label: '线轴秤卡 [2, 9/4]：相对标称 2 只向高侧展开 1/4（与玻璃未同向）' },
  token: { name: 'Token scale card', reference: '1', direction: 'symmetric', label: '标块秤卡 [3/4, 5/4]：标称 1 两侧各 1/4' },
  total: { name: 'Total scale card', label: '总秤卡（同一组货合计）' },
});

export function fieldScenario(total = FIELD_TOTAL_AMENDED, cards = FIELD_CARDS) {
  return {
    id: 'gsb-solo-402-6',
    slots: { ...FIELD_SLOTS },
    feet: { ...FIELD_AS_BUILT_FEET },
    cards: normalizeCards(cards),
    total: normalizeInterval(total),
    ratings: { ...RATING },
    spareSeats: { ...SPARE_SOCKET },
    singleTorqueLimit: SINGLE_TORQUE_LIMIT,
  };
}

export function normalizeInterval(interval) {
  if (!Array.isArray(interval) || interval.length !== 2) {
    throw new Error('A scale card must be a closed [lo, hi] interval.');
  }
  const lo = Frac.of(interval[0]);
  const hi = Frac.of(interval[1]);
  if (lo.gt(hi)) throw new Error(`Closed interval has lo ${lo} > hi ${hi}`);
  return [lo, hi];
}

export function normalizeCards(cards) {
  const out = {};
  for (const id of CARGO_IDS) {
    if (!Array.isArray(cards[id]) || cards[id].length !== 2) {
      throw new Error(`Scale card for ${id} must be [lo, hi].`);
    }
    out[id] = normalizeInterval(cards[id]);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Feasible polytope + exact vertex enumeration.
// ---------------------------------------------------------------------------

// The eight constraint planes of F in (g, c, t):
//   0 g=lo_g  1 g=hi_g  2 c=lo_c  3 c=hi_c
//   4 t=lo_t  5 t=hi_t  6 S=Tlo   7 S=Thi
function constraintPlanes(cards, total) {
  const [gL, gH] = cards.glass;
  const [cL, cH] = cards.coil;
  const [tL, tH] = cards.token;
  const [TL, TH] = total;
  const one = Frac.ONE;
  const zero = Frac.ZERO;
  return [
    { a: [one, zero, zero], b: gL },
    { a: [one, zero, zero], b: gH },
    { a: [zero, one, zero], b: cL },
    { a: [zero, one, zero], b: cH },
    { a: [zero, zero, one], b: tL },
    { a: [zero, zero, one], b: tH },
    { a: [one, one, one], b: TL },
    { a: [one, one, one], b: TH },
  ];
}

function solve3(planes) {
  const m = planes.map(p => [...p.a.map(Frac.of), Frac.of(p.b)]);
  for (let col = 0; col < 3; col++) {
    let pivot = col;
    while (pivot < 3 && m[pivot][col].eq(Frac.ZERO)) pivot++;
    if (pivot === 3) return null; // rank deficient
    [m[col], m[pivot]] = [m[pivot], m[col]];
    const pv = m[col][col];
    m[col] = m[col].map(x => x.div(pv));
    for (let r = 0; r < 3; r++) {
      if (r === col) continue;
      const factor = m[r][col];
      if (factor.eq(Frac.ZERO)) continue;
      m[r] = m[r].map((x, k) => x.sub(factor.mul(m[col][k])));
    }
  }
  return [m[0][3], m[1][3], m[2][3]];
}

export function cargoInFeasibleSet(point, scenario) {
  const [g, c, t] = point.map(Frac.of);
  const { cards, total } = scenario;
  const within = (v, [lo, hi]) => v.ge(lo) && v.le(hi);
  if (!within(g, cards.glass) || !within(c, cards.coil) || !within(t, cards.token)) return false;
  const sum = g.add(c).add(t);
  return sum.ge(total[0]) && sum.le(total[1]);
}

// Returns the distinct vertices of F as [[Frac g, Frac c, Frac t], ...],
// sorted lexicographically for deterministic witnesses. Empty array means the
// cards are mutually inconsistent (no measured cargo group can satisfy them).
export function feasibleVertices(scenario) {
  const cards = scenario.cards ?? normalizeCards(scenario.cardsInput);
  const total = scenario.total ?? normalizeInterval(scenario.totalInput);
  const planes = constraintPlanes(cards, total);
  const seen = new Set();
  const vertices = [];
  const combos = [];
  for (let i = 0; i < 8; i++)
    for (let j = i + 1; j < 8; j++)
      for (let k = j + 1; k < 8; k++) combos.push([i, j, k]);
  for (const [i, j, k] of combos) {
    const point = solve3([planes[i], planes[j], planes[k]]);
    if (!point) continue;
    if (!cargoInFeasibleSet(point, { cards, total })) continue;
    const key = point.map(fkey).join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    vertices.push(point);
  }
  vertices.sort((a, b) => {
    for (let i = 0; i < 3; i++) {
      const cmp = a[i].cmp(b[i]);
      if (cmp !== 0) return cmp;
    }
    return 0;
  });
  return vertices;
}

// ---------------------------------------------------------------------------
// Exact beam reactions for a FIXED slot layout and VARIABLE masses.
// Physics mirrors src/reaction.mjs: for two ordered supports the right
// reaction is moment-about-left / span and the left reaction is W - right.
// ---------------------------------------------------------------------------

export function reactionsFor(masses, slots, feet) {
  const mass = {};
  for (const id of CARGO_IDS) mass[id] = Frac.of(masses[id]);
  const ordered = Object.entries(feet).sort((a, b) => a[1] - b[1]);
  const totalMass = CARGO_IDS.reduce((sum, id) => sum.add(mass[id]), Frac.ZERO);
  const momentAbout = x => CARGO_IDS.reduce(
    (sum, id) => sum.add(mass[id].mul(Frac.of(slots[id] - x))), Frac.ZERO,
  );

  if (ordered.length === 1) {
    const [id, x] = ordered[0];
    return { kind: 'single', moment: momentAbout(x), reactions: { [id]: totalMass }, totalMass };
  }
  if (ordered.length !== 2) throw new Error('Bearing Shift signs a beam with one or two feet.');
  const [[leftId, leftX], [rightId, rightX]] = ordered;
  const span = Frac.of(rightX - leftX);
  const moment = momentAbout(leftX);
  const rightLoad = moment.div(span);
  const leftLoad = totalMass.sub(rightLoad);
  return {
    kind: 'double',
    moment,
    reactions: { [leftId]: leftLoad, [rightId]: rightLoad },
    totalMass,
  };
}

function envelope(vertices, project) {
  let min = null;
  let max = null;
  for (const witness of vertices) {
    const value = project(witness);
    if (!min || value.cmp(min.value) < 0) min = { value, witness };
    if (!max || value.cmp(max.value) > 0) max = { value, witness };
  }
  return { min, max };
}

// ---------------------------------------------------------------------------
// Robust certification of one geometry over the whole feasible set.
// ---------------------------------------------------------------------------

export function certifyGeometry(scenario, geometry) {
  const slots = geometry.slots ?? scenario.slots;
  const feet = geometry.feet ?? scenario.feet;
  const ratings = scenario.ratings;
  const torqueLimit = Frac.of(scenario.singleTorqueLimit ?? SINGLE_TORQUE_LIMIT);
  const vertices = feasibleVertices({ cards: scenario.cards, total: scenario.total });

  if (vertices.length === 0) {
    return {
      ok: false,
      feasibleSet: false,
      vertexCount: 0,
      vertices: [],
      checks: [{
        kind: 'card-consistency',
        passed: false,
        margin: null,
        message: '秤卡交集为空：分项区间与总秤卡没有任何共同货组，不能据此签收。',
      }],
      tightestMargin: null,
      envelopes: null,
    };
  }

  const footIds = Object.keys(feet);
  const reactionEnvelopes = {};
  const momentEnvelope = envelope(vertices, w => reactionsFor(massesOf(w), slots, feet).moment);
  for (const id of footIds) {
    reactionEnvelopes[id] = envelope(
      vertices,
      w => reactionsFor(massesOf(w), slots, feet).reactions[id],
    );
  }
  const totalEnvelope = envelope(vertices, w => reactionsFor(massesOf(w), slots, feet).totalMass);

  const checks = [];
  for (const id of footIds) {
    const rate = Frac.of(ratings[id]);
    const env = reactionEnvelopes[id];
    checks.push({
      kind: 'no-pull',
      foot: id,
      passed: env.min.value.ge(Frac.ZERO),
      worst: env.min,
      margin: env.min.value, // headroom from a negative reaction
      limit: Frac.ZERO,
      message: `${id} 最小反力 ${env.min.value}（最坏货组 ${witnessText(env.min.witness)}）；不得为负。`,
    });
    checks.push({
      kind: 'overload',
      foot: id,
      passed: env.max.value.le(rate),
      worst: env.max,
      margin: rate.sub(env.max.value), // headroom to the rating
      limit: rate,
      message: `${id} 最大反力 ${env.max.value} / 额定 ${rate}（最坏货组 ${witnessText(env.max.witness)}）。`,
    });
  }

  if (footIds.length === 1) {
    // Single bearing must carry the total and survive the signed torque cap.
    const id = footIds[0];
    const absWorst = vertices
      .map(w => ({ value: reactionsFor(massesOf(w), slots, feet).moment.abs(), witness: w }))
      .reduce((a, b) => (b.value.cmp(a.value) > 0 ? b : a));
    checks.push({
      kind: 'single-torque',
      foot: id,
      passed: absWorst.value.le(torqueLimit),
      worst: absWorst,
      margin: torqueLimit.sub(absWorst.value),
      limit: torqueLimit,
      message: `单脚 ${id} 最大 |力矩| ${absWorst.value}，上限 ±${torqueLimit}（最坏货组 ${witnessText(absWorst.witness)}）。`,
    });
    checks.push({
      kind: 'single-total',
      foot: id,
      passed: totalEnvelope.max.value.le(Frac.of(ratings[id])),
      worst: totalEnvelope.max,
      margin: Frac.of(ratings[id]).sub(totalEnvelope.max.value),
      limit: Frac.of(ratings[id]),
      message: `单脚 ${id} 总载重最大 ${totalEnvelope.max.value} / 额定 ${ratings[id]}（最坏货组 ${witnessText(totalEnvelope.max.witness)}）。`,
    });
  }

  const margins = checks.filter(c => c.margin).map(c => c.margin);
  const tightestMargin = margins.reduce((a, b) => (a.cmp(b) <= 0 ? a : b), margins[0] ?? null);
  const ok = checks.every(c => c.passed);

  return {
    ok,
    feasibleSet: true,
    vertexCount: vertices.length,
    vertices,
    slots: { ...slots },
    feet: { ...feet },
    checks,
    tightestMargin,
    envelopes: { reactions: reactionEnvelopes, moment: momentEnvelope, total: totalEnvelope },
  };
}

function massesOf(w) {
  return { glass: w[0], coil: w[1], token: w[2] };
}

export function witnessText(w) {
  if (!w) return '—';
  return `(玻璃 ${w[0]}, 线轴 ${w[1]}, 标块 ${w[2]})`;
}

// ---------------------------------------------------------------------------
// The one-move decision space.
//
// The as-built field state has cargo at the designated (3,6,8) and only the
// original P at socket 4. The sign-off budget is ONE adjustment: either one
// neighboring cargo slide of one load, or one foot action. Per the workshop
// rules P cannot slide without a second bearing, and spares only fit their
// registered seats (Q->5, J->6). Fitting a spare is one foot action and is the
// only foot action reachable from P4 alone.
// ---------------------------------------------------------------------------

export function oneMovePlans(scenario) {
  const slots = { ...scenario.slots };
  const feet = { ...scenario.feet };
  const plans = [{
    id: 'keep-p4',
    label: '维持原脚 P 在 4（不做动作）',
    kind: 'keep',
    glassTouches: 0,
    cargoMoves: 0,
    action: null,
    slots: { ...slots },
    feet: { ...feet },
  }];

  for (const id of ['Q', 'J']) {
    const seat = scenario.spareSeats[id] ?? SPARE_SOCKET[id];
    if (Object.values(feet).includes(seat)) continue;
    plans.push({
      id: `fit-${id}`,
      label: `装备脚 ${id} 到真实座位 ${seat}（一次足动作，不碰玻璃）`,
      kind: 'fit',
      foot: id,
      seat,
      glassTouches: 0,
      cargoMoves: 0,
      action: { type: 'fit', id },
      slots: { ...slots },
      feet: { ...feet, [id]: seat },
    });
  }

  for (const id of CARGO_IDS) {
    for (const delta of [-1, 1]) {
      const target = slots[id] + delta;
      if (target < 0 || target >= LENGTH) continue;
      if (Object.values(slots).includes(target)) continue; // cargo-vs-cargo obstruction
      const nextSlots = { ...slots, [id]: target };
      plans.push({
        id: `slide-${id}-${delta > 0 ? 'right' : 'left'}`,
        label: `把${{ glass: '玻璃', coil: '线轴', token: '标块' }[id]}从 ${slots[id]} ${delta > 0 ? '右移' : '左移'}到 ${target}（一次挪货）`,
        kind: 'cargo',
        load: id,
        delta,
        glassTouches: id === 'glass' ? 1 : 0,
        cargoMoves: 1,
        action: { type: 'cargo', id, delta },
        slots: nextSlots,
        feet: { ...feet },
      });
    }
  }
  return plans;
}

// Robustly certify every allowed one-move plan and rank them:
// signable first; then fewer glass touches (operator preference); then larger
// tightest safety margin (acceptance headroom to overload / negative reaction).
export function rankPlans(scenario) {
  const ranked = oneMovePlans(scenario).map(plan => ({
    ...plan,
    cert: certifyGeometry(scenario, plan),
  }));
  ranked.sort((a, b) => {
    if (a.cert.ok !== b.cert.ok) return a.cert.ok ? -1 : 1;
    if (a.glassTouches !== b.glassTouches) return a.glassTouches - b.glassTouches;
    const ma = a.cert.tightestMargin;
    const mb = b.cert.tightestMargin;
    if (ma && mb) return mb.cmp(ma);
    return 0;
  });
  return ranked;
}

// ---------------------------------------------------------------------------
// Plain (JSON-friendly) rendering for the CLI / page.
// ---------------------------------------------------------------------------

export function fracText(f) { return f instanceof Frac ? f.toString() : Frac.parse(f).toString(); }

export function witnessPlain(w) {
  if (!w) return null;
  return {
    glass: w[0].toString(),
    coil: w[1].toString(),
    token: w[2].toString(),
    glassValue: w[0].toNumber(),
    coilValue: w[1].toNumber(),
    tokenValue: w[2].toNumber(),
    sum: w[0].add(w[1]).add(w[2]).toString(),
    sumValue: w[0].add(w[1]).add(w[2]).toNumber(),
  };
}

export function certificationPlain(cert) {
  return {
    ok: cert.ok,
    feasibleSet: cert.feasibleSet,
    vertexCount: cert.vertexCount,
    tightestMargin: cert.tightestMargin ? cert.tightestMargin.toString() : null,
    checks: cert.checks.map(c => ({
      kind: c.kind,
      foot: c.foot ?? null,
      passed: c.passed,
      margin: c.margin ? c.margin.toString() : null,
      message: c.message,
      worst: c.worst ? witnessPlain(c.worst.witness) : null,
      worstValue: c.worst ? c.worst.value.toString() : null,
    })),
  };
}
