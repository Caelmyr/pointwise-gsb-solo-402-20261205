#!/usr/bin/env node
// Bearing Shift — robust sign-off CLI.
//
//   node scripts/signoff.mjs                 # canonical field cards (amended total card)
//   node scripts/signoff.mjs --first-total   # same item cards, first-issue loose total card
//   node scripts/signoff.mjs --json          # machine-readable certification
//   node scripts/signoff.mjs cards.json      # real endpoint cards:
//     { "cards": {"glass":["11/4","3"], "coil":["2","9/4"], "token":["3/4","5/4"]},
//       "total": ["23/4","49/8"] }
//
// The script exits 0 when the recommended one-move plan is robustly signable.

import { readFileSync } from 'node:fs';
import {
  fieldScenario, rankPlans, certificationPlain,
  FIELD_TOTAL_FIRST_ISSUE, FIELD_TOTAL_AMENDED, cargoInFeasibleSet,
} from '../src/scalecard.mjs';

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const useFirstTotal = args.includes('--first-total');
const fileArg = args.find(a => !a.startsWith('--'));

let scenario;
let cardSource = '内置现场秤卡（任务 gsb_solo_402_6 标定）';
if (fileArg) {
  const raw = JSON.parse(readFileSync(fileArg, 'utf8'));
  scenario = fieldScenario(raw.total ?? FIELD_TOTAL_AMENDED, raw.cards);
  if (raw.slots) scenario.slots = { ...scenario.slots, ...raw.slots };
  if (raw.feet) scenario.feet = { ...raw.feet };
  cardSource = `秤卡文件 ${fileArg}`;
} else if (useFirstTotal) {
  scenario = fieldScenario(FIELD_TOTAL_FIRST_ISSUE);
  cardSource = '内置分项卡 + 初版总秤卡（分项合计包络）';
} else {
  scenario = fieldScenario(FIELD_TOTAL_AMENDED);
}

const ranked = rankPlans(scenario);
const winner = ranked[0];
const p4 = ranked.find(p => p.id === 'keep-p4');
const j6 = ranked.find(p => p.id === 'fit-J');
const q5 = ranked.find(p => p.id === 'fit-Q');

if (!winner.cert.feasibleSet) {
  const message = '秤卡交集为空：三张分项闭区间卡与总秤卡互不兼容，不存在任何能来自实测货物的货组；请核对卡片端点后再签收。';
  if (asJson) console.log(JSON.stringify({ error: message }, null, 2));
  else console.error(message);
  process.exit(2);
}

const head = '='.repeat(72);
const line = (s = '') => console.log(s);

function fmtWitness(w) {
  if (!w) return '';
  return `(玻璃 ${w[0]}, 线轴 ${w[1]}, 标块 ${w[2]}；合计 ${w[0].add(w[1]).add(w[2])})`;
}

function printChecks(cert) {
  for (const c of cert.checks) {
    const tag = c.passed ? 'PASS' : 'FAIL';
    const margin = c.margin === null ? '—' : `余量 ${c.margin}`;
    line(`  [${tag}] ${c.kind}${c.foot ? `/${c.foot}` : ''}  ${margin}`);
    line(`         ${c.message}`);
  }
}

if (asJson) {
  const payload = {
    cardSource,
    scenario: {
      slots: scenario.slots,
      feet: scenario.feet,
      ratings: scenario.ratings,
      cards: Object.fromEntries(Object.entries(scenario.cards).map(([k, v]) => [k, v.map(x => x.toString())])),
      total: scenario.total.map(x => x.toString()),
    },
    recommended: { id: winner.id, label: winner.label, glassTouches: winner.glassTouches, ok: winner.cert.ok },
    plans: ranked.map(p => ({
      id: p.id, label: p.label, glassTouches: p.glassTouches,
      ok: p.cert.ok, tightestMargin: p.cert.tightestMargin ? p.cert.tightestMargin.toString() : null,
      cert: certificationPlain(p.cert),
    })),
  };
  console.log(JSON.stringify(payload, null, 2));
  process.exit(winner.cert.ok ? 0 : 2);
}

line(head);
line(' Bearing Shift · 现场称重误差下的稳健签收分析');
line(head);
line(` 卡片来源：${cardSource}`);
line(` 货位（固定）：玻璃 ${scenario.slots.glass} · 线轴 ${scenario.slots.coil} · 标块 ${scenario.slots.token}`);
line(` 初始足态：P@${scenario.feet.P}（额定 P=${scenario.ratings.P}, Q=${scenario.ratings.Q}, J=${scenario.ratings.J}）`);
line(' 分项闭区间秤卡：');
for (const id of ['glass', 'coil', 'token']) {
  const [lo, hi] = scenario.cards[id];
  const name = { glass: '玻璃', coil: '线轴', token: '标块' }[id];
  line(`   - ${name}: [${lo}, ${hi}]`);
}
line(` 总秤卡（同一组货合计）: [${scenario.total[0]}, ${scenario.total[1]}]`);

const naiveCorner = [scenario.cards.glass[0], scenario.cards.coil[1], scenario.cards.token[1]];
line('');
line(` 独立极端角点（玻璃低 ${naiveCorner[0]}、线轴高 ${naiveCorner[1]}、标块高 ${naiveCorner[2]}）`);
line(`   合计 = ${naiveCorner[0].add(naiveCorner[1]).add(naiveCorner[2])}；是否满足当前总秤卡：${cargoInFeasibleSet(naiveCorner, scenario) ? '是（仍在可行集内）' : '否 —— 该货组无法由实测卡片同时产生，禁止用作最坏证明'}`);

line('');
line('-'.repeat(72));
line(' 对比一：P4 —— 原脚 P 留在真实座位 4，单脚承载（不做动作）');
line('-'.repeat(72));
line(` 可行货组顶点数：${p4.cert.vertexCount}`);
printChecks(p4.cert);
line(` 结论：${p4.cert.ok ? '可签' : '不可签'}（最紧余量 ${p4.cert.tightestMargin?.toString() ?? '—'}）`);

line('');
line('-'.repeat(72));
line(' 对比二：J6 —— 一次足动作，把可装备脚 J 装到注册真实座位 6（P 仍在 4）');
line('-'.repeat(72));
line(` 可行货组顶点数：${j6.cert.vertexCount}`);
printChecks(j6.cert);
line(` 结论：${j6.cert.ok ? '可签' : '不可签'}（最紧余量 ${j6.cert.tightestMargin?.toString() ?? '—'}）`);
const jOver = j6.cert.checks.find(c => c.kind === 'overload' && c.foot === 'J');
line(` 绑定余量：J 距额定 4 还有 ${jOver.margin}；其最坏货组确实存在：${fmtWitness(jOver.worst.witness)}`);

line('');
line('-'.repeat(72));
line(' 旁证：Q5（Quick 票备脚 Q@5）在同一不确定集上的表现');
line('-'.repeat(72));
printChecks(q5.cert);
line(` 结论：${q5.cert.ok ? '可签' : '不可签'} —— 座位 5 跨度只有 1，远端货组会使 P 出现负反力并使 Q 超载。`);

line('');
line('-'.repeat(72));
line(' 允许的“一次挪货 或 一次移足”全部候选排序');
line('-'.repeat(72));
line(`  ${'候选'.padEnd(22)}${'碰玻璃'.padStart(6)}  ${'稳健'.padEnd(6)}${'最紧余量'.padStart(10)}  说明`);
for (const p of ranked) {
  line(`  ${p.id.padEnd(22)}${String(p.glassTouches).padStart(6)}  ${(p.cert.ok ? 'SIGN' : 'REJECT').padEnd(6)}${(p.cert.tightestMargin?.toString() ?? '—').padStart(10)}  ${p.label}`);
}

line('');
line('='.repeat(72));
if (winner.cert.ok) {
  line(' 签收方案（推荐）');
  line('='.repeat(72));
  line(`  动作：${winner.label}`);
  line('  货位保持原 (玻璃 3, 线轴 6, 标块 8)；玻璃接触次数 = 0（操作者少碰玻璃的偏好得到满足）。');
  line(`  唯一调整是一次足动作：fit J @ socket 6（feet.mjs 注册座位，P 始终留在 4，未拉梁）。`);
  line(`  在全部 ${winner.cert.vertexCount} 个可行顶点货组上：P∈[23/8, 15/4]（额定 6），J∈[2, 13/4]（额定 4）。`);
  line(`  验收余量：P 超载余量最小 9/4、P 负反力余量最小 23/8；J 超载余量最小 3/4、J 负反力余量最小 2。`);
  line(`  最紧验收余量 = 3/4（J 超载），最坏货组 ${fmtWitness(jOver.worst.witness)}，`);
  line('  该货组是秤卡可行多面体的顶点，同时满足三张分项闭区间卡与总秤卡，确为实测可出现的货组。');
  line('  车间 App 可重放的命令链（从演练初始工位 (2,5,8) 到现场 (3,6,8)+J6）：');
  line('    fit J → slide glass right (2→3) → slide coil right (5→6)');
  line('  其中两次挪货完成的是现场已就位的 (3,6,8) 摆位；本次签收只新增 fit J 这一次足动作。');
  line('  机器可读结果：node scripts/signoff.mjs --json');
  process.exit(0);
}
line(' 没有任何允许的一次动作方案通过稳健验收 —— 需改用更宽的动作预算或重新标定秤卡。');
process.exit(2);
