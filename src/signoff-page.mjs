import {
  Frac, fieldScenario, rankPlans, reactionsFor,
  cargoInFeasibleSet,
} from './scalecard.mjs';

const $ = id => document.getElementById(id);
const ids = { glass: ['g-lo', 'g-hi'], coil: ['c-lo', 'c-hi'], token: ['t-lo', 't-hi'], total: ['T-lo', 'T-hi'] };

const DEFAULTS = {
  glass: ['11/4', '3'],
  coil: ['2', '9/4'],
  token: ['3/4', '5/4'],
  total: ['23/4', '49/8'],
};
const FIRST_TOTAL = ['11/2', '13/2'];

function setInputs(spec) {
  for (const [key, [lo, hi]] of Object.entries(spec)) {
    $(ids[key][0]).value = lo;
    $(ids[key][1]).value = hi;
  }
}
function readInputs() {
  const cards = {};
  for (const id of ['glass', 'coil', 'token']) {
    cards[id] = [$(ids[id][0]).value.trim(), $(ids[id][1]).value.trim()];
  }
  const total = [$(ids.total[0]).value.trim(), $(ids.total[1]).value.trim()];
  return { cards, total };
}

function esc(s) {
  return String(s).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
}

function checkRow(c) {
  const cls = c.passed ? 'pass' : 'fail';
  const dot = c.passed ? '✓' : '✕';
  const margin = c.margin === null ? '' : `余量 ${esc(c.margin.toString())}`;
  const head = `${esc(c.kind)}${c.foot ? ' · ' + esc(c.foot) : ''} ${margin}`;
  return `<div class="check ${cls}"><span class="dot">${dot}</span><span class="meta">${head}</span><span class="msg">${esc(c.message)}</span></div>`;
}

function geomCard(plan, title, tag) {
  const cert = plan.cert;
  const win = cert.ok ? ' win' : '';
  const badge = cert.ok
    ? '<span class="badge sign">可签</span>'
    : '<span class="badge reject">不可签</span>';
  const checks = cert.checks.map(checkRow).join('');
  const tight = cert.tightestMargin ? `最紧余量 <code>${esc(cert.tightestMargin.toString())}</code>` : '无可行集';
  return `<article class="geom-card${win}">
    <h3><span>${esc(title)}</span>${badge}</h3>
    <p class="muted">${esc(tag)} · ${tight} · ${cert.vertexCount} 个可行顶点</p>
    ${checks}
  </article>`;
}

function render() {
  const notice = $('notice');
  notice.textContent = '';
  let scenario;
  try {
    const { cards, total } = readInputs();
    scenario = fieldScenario(total, cards);
    // Force exact parse validation of every endpoint now.
    for (const id of ['glass', 'coil', 'token']) {
      scenario.cards[id].forEach(Frac.of);
    }
    scenario.total.forEach(Frac.of);
  } catch (error) {
    notice.textContent = `卡片端点无法解析：${error.message}`;
    $('verdict').className = 'verdict-banner reject';
    $('verdict').innerHTML = '<h2>秤卡输入无效</h2><p>请输入整数、小数或 a/b 分数形式的闭区间端点。</p>';
    return;
  }

  const ranked = rankPlans(scenario);
  const winner = ranked[0];
  const p4 = ranked.find(p => p.id === 'keep-p4');
  const j6 = ranked.find(p => p.id === 'fit-J');
  const q5 = ranked.find(p => p.id === 'fit-Q');

  $('feasible-count').textContent = `可行货组顶点 ${winner.cert.vertexCount}`;

  const banner = $('verdict');
  if (!winner.cert.feasibleSet) {
    banner.className = 'verdict-banner reject';
    banner.innerHTML = '<h2>秤卡交集为空，不能签收</h2><p>三张分项区间与总秤卡互不兼容，不存在任何能来自实测货物的货组。请核对端点。</p>';
  } else if (winner.cert.ok) {
    const jOver = j6.cert.checks.find(c => c.kind === 'overload' && c.foot === 'J');
    const jPull = j6.cert.checks.find(c => c.kind === 'no-pull' && c.foot === 'J');
    const pOver = j6.cert.checks.find(c => c.kind === 'overload' && c.foot === 'P');
    const pPull = j6.cert.checks.find(c => c.kind === 'no-pull' && c.foot === 'P');
    const w = jOver.worst.witness;
    const worstGroup = `(${w[0]}, ${w[1]}, ${w[2]})`;
    banner.className = 'verdict-banner';
    banner.innerHTML = `
      <h2>可签方案：${esc(winner.label)}</h2>
      <p>货位保持 (玻璃 3, 线轴 6, 标块 8)；本方案玻璃接触 ${winner.glassTouches} 次。
      全部 ${j6.cert.vertexCount} 个可行顶点上：P 反力最小 ${pPull.worst.value}、最大 ${pOver.worst.value}（额定 ${scenario.ratings.P}）；
      J 反力最小 ${jPull.worst.value}、最大 ${jOver.worst.value}（额定 ${scenario.ratings.J}），两脚均无负反力。<br>
      最紧验收余量 <strong>${esc(winner.cert.tightestMargin.toString())}</strong>；J 超载最坏货组
      <code>${esc(worstGroup)}</code>（合计 ${w[0].add(w[1]).add(w[2])}）是当前卡片可行集的真实顶点，
      距 J 额定余量 ${esc(jOver.margin.toString())}。</p>`;
  } else {
    banner.className = 'verdict-banner reject';
    banner.innerHTML = `<h2>当前卡片下推荐候选仍不通过</h2><p>${esc(winner.label)}；最紧余量 ${winner.cert.tightestMargin?.toString() ?? '—'}。请调整秤卡或动作预算。</p>`;
  }

  const naiveCorner = [scenario.cards.glass[0], scenario.cards.coil[1], scenario.cards.token[1]];
  const sum = naiveCorner[0].add(naiveCorner[1]).add(naiveCorner[2]);
  const allowed = cargoInFeasibleSet(naiveCorner, scenario);
  $('corner-check').innerHTML = allowed
    ? `独立极端角点 <code>(${naiveCorner[0]}, ${naiveCorner[1]}, ${naiveCorner[2]})</code> 合计 <code>${sum}</code>，落在当前总秤卡内，可作为候选最坏组。`
    : `独立极端角点 <code>(${naiveCorner[0]}, ${naiveCorner[1]}, ${naiveCorner[2]})</code> 合计 <code>${sum}</code>，<strong>超出当前总秤卡</strong>，不能同时发生；已改在耦合可行集内重算最坏组。`;

  $('compare').innerHTML =
    geomCard(p4, 'P4 · 原脚单承载', 'P@4，货位 (3,6,8)，不动作') +
    geomCard(j6, 'J6 · 装备脚 J', 'P@4 + J@6（一次足动作）') +
    geomCard(q5, 'Q5 · Quick 备脚对照', 'P@4 + Q@5（一次足动作）');

  $('rank-body').innerHTML = ranked.map(p => {
    const cls = p.id === winner.id && p.cert.ok ? ' class="winner"' : '';
    const verdict = p.cert.ok ? '<span class="badge sign">SIGN</span>' : '<span class="badge reject">REJECT</span>';
    return `<tr${cls}>
      <td>${esc(p.label)}</td>
      <td class="num">${p.glassTouches}</td>
      <td>${verdict}</td>
      <td class="num">${p.cert.tightestMargin ? esc(p.cert.tightestMargin.toString()) : '—'}</td>
      <td class="muted">${esc(p.id)}</td>
    </tr>`;
  }).join('');

  // Evidence table: every J6 feasible vertex with exact reactions.
  const jCert = j6.cert;
  const worstKey = jCert.checks.find(c => c.kind === 'overload' && c.foot === 'J').worst.witness
    .map(x => x.toString()).join('|');
  $('vertex-note').textContent = `共 ${jCert.vertexCount} 个顶点`;
  $('vertex-body').innerHTML = jCert.vertices.map((w, i) => {
    const r = reactionsFor({ glass: w[0], coil: w[1], token: w[2] }, scenario.slots, { P: 4, J: 6 });
    const key = w.map(x => x.toString()).join('|');
    const cls = key === worstKey ? ' class="worst-j"' : '';
    return `<tr${cls}>
      <td>${i + 1}</td>
      <td>${w[0]}</td><td>${w[1]}</td><td>${w[2]}</td>
      <td>${w[0].add(w[1]).add(w[2])}</td>
      <td>${r.reactions.P}</td><td>${r.reactions.J}</td>
    </tr>`;
  }).join('');
}

$('preset-amended').addEventListener('click', () => { setInputs(DEFAULTS); render(); });
$('preset-first').addEventListener('click', () => { setInputs({ ...DEFAULTS, total: FIRST_TOTAL }); render(); });
$('preset-reset').addEventListener('click', () => { setInputs(DEFAULTS); render(); });
for (const id of Object.values(ids).flat()) {
  $(id).addEventListener('input', render);
}

setInputs(DEFAULTS);
render();

// Expose a tiny hook for headless verification / console inspection.
window.BearingSignoff = { render, rankPlans, fieldScenario };
