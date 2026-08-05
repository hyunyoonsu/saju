/**
 * 사주 결과 리포트 렌더러 + CLI
 *
 * [대화형으로 쓰려면]  node saju.js
 * [인자로 바로 쓰려면]
 *   node output/report.js 1990-06-15 12:00 M
 *   node output/report.js 1990-06-15 12:00 F --lon 129.0756   (부산)
 *   node output/report.js 2033-11-01 12:00 M --lunar --leap   (음력 윤달)
 *   node output/report.js 1990-06-15 --unknown-time M         (출생 시각 미상)
 *
 * 옵션: --lunar  --leap  --lon <경도>  --zi(야자시)  --unknown-time  --json
 */

const saju = require('../index.js');
const engine = require('../core/saju-engine.js');
const { buildTrueSolarNote } = require('./toLlmSummary.js');

const S = engine.HEAVENLY_STEMS, B = engine.EARTHLY_BRANCHES;
const SC = engine.HEAVENLY_STEMS_CHI, BC = engine.EARTHLY_BRANCHES_CHI;
const PN = { year: '년주', month: '월주', day: '일주', time: '시주' };
const KEYS = ['year', 'month', 'day', 'time'];
const WARN = '⚠';

const line = (c = '─') => console.log(c.repeat(74));
function head(t) { console.log(''); line('═'); console.log('  ' + t); line('═'); }
function sub(t) { console.log('\n▸ ' + t); }
function pad(s, n) {
  let w = 0;
  for (const ch of String(s)) w += /[ᄀ-ᇿ　-鿿가-힯]/.test(ch) ? 2 : 1;
  return String(s) + ' '.repeat(Math.max(0, n - w));
}

/**
 * 리포트 출력
 * @param {object} r calculateSaju 결과 (relations 포함)
 * @param {object} [opts]
 * @param {boolean} [opts.timeUnknown] 출생 시각 미상 — 시주 관련 지표에 경고 표기
 * @param {string}  [opts.name] 이름 (있으면 머리말에 표시)
 */
function renderReport(r, opts = {}) {
  const TU = !!opts.timeUnknown;
  const bi = r.birthInfo, rel = r.relations;
  // 시주가 관여하면 표시할 마커
  const wt = (keys) => (TU && [].concat(keys).indexOf('time') !== -1 ? ' ' + WARN : '');

  head('사주 결과 리포트' + (opts.name ? '   —   ' + opts.name : ''));

  sub('입력 정보');
  const L = bi.lunar;
  console.log(`  입력 달력   : ${bi.calendar === 'lunar' ? '음력' : '양력'}` +
    (L ? `  ${L.year}-${L.month}-${L.day}${L.isLeapMonth ? ' (윤달)' : ''}` : ''));
  console.log(`  양력 환산   : ${bi.solar.year}-${String(bi.solar.month).padStart(2, '0')}-${String(bi.solar.day).padStart(2, '0')} ` +
    (TU ? '(시각 미상)' : `${String(bi.solar.hour).padStart(2, '0')}:${String(bi.solar.minute).padStart(2, '0')}`));
  console.log(`  성별 / 경도 : ${bi.gender === 'F' ? '여' : '남'} / ${bi.correction.longitude}°`);
  console.log(`  일주 전환   : ${bi.dayBoundary === 'zi' ? '야자시(23시)' : '조자시(자정)'}`);

  if (TU) {
    console.log('');
    line('!');
    console.log(`  ${WARN}  출생 시각 미상 — 정오(12:00)를 가정해 계산했습니다.`);
    console.log('     · 시주(時柱)와 시주가 관여하는 지표는 근거가 없습니다. ' + WARN + ' 표시를 달아뒀습니다.');
    console.log('     · 일주(日柱)도 자정 무렵 출생이면 하루 어긋날 수 있습니다.');
    console.log('     · 대운수는 절입까지의 일수로 정해지므로 ±1세 오차가 생길 수 있습니다.');
    line('!');
  }

  sub('시각 보정 내역');
  const c = bi.correction;
  console.log(`  진태양시    : ${String(bi.trueSolarTime.hour).padStart(2, '0')}:${String(bi.trueSolarTime.minute).padStart(2, '0')}` +
    `  (입력 대비 ${c.totalShiftMin > 0 ? '+' : ''}${c.totalShiftMin}분)${TU ? '  ' + WARN + ' 가정값 기준' : ''}`);
  console.log(`  표준시      : UTC+${(c.standardOffsetMin / 60).toFixed(1)}` +
    `${c.preStandardTime ? ' (표준시 제정 이전 — 지방평균시)' : ''}`);
  console.log(`  서머타임    : ${c.dstApplied ? '적용됨 (-1시간)' : '해당 없음'}`);
  console.log(`  균시차      : ${c.equationOfTimeMin}분`);
  // 축약본의 trueSolarTimeNote 와 같은 함수로 만든 같은 문장 — 보정이 시지를 바꿨는지의 결론
  console.log(`  시지 판정   : ${buildTrueSolarNote(bi, TU)}`);

  // ── 1. 사주팔자 ──────────────────────────────────────────
  head('1. 사주팔자 (四柱八字)   ' + r.sajuString + (TU ? '   ' + WARN + ' 시주 미확정' : ''));
  const W = 11;
  console.log(`  ${pad('', W)}${KEYS.map((k) => pad(PN[k] + (TU && k === 'time' ? ' ' + WARN : ''), 14)).join('')}`);
  line();
  const row = (label, fn) => console.log(`  ${pad(label, W)}${KEYS.map((k) => pad(fn(r.pillars[k], k), 14)).join('')}`);
  row('천간', (p) => `${SC[p.stem]} ${S[p.stem]}(${p.stemElement})`);
  row('지지', (p) => `${BC[p.branch]} ${B[p.branch]}(${p.branchElement})`);
  row('천간 십신', (p) => p.stemTenGod);
  row('지지 십신', (p) => p.branchTenGod);
  row('십이운성', (p, k) => rel.십이운성[k]);
  row('십이신살', (p, k) => rel.신살.일지기준.byPillar[k] || '-');
  console.log(`\n  일간(日干) : ${SC[r.dayMaster]} ${S[r.dayMaster]} — 사주의 주체`);
  console.log(`  띠         : ${r.pillars.year.animal}`);

  sub('지장간 (支藏干)');
  KEYS.forEach((k) => {
    const p = r.pillars[k];
    console.log(`  ${pad(PN[k] + ' ' + B[p.branch] + (TU && k === 'time' ? WARN : ''), 11)}` +
      p.hiddenStems.map((h) => `${h.role} ${h.chinese}${h.stemName}(${h.tenGod})`).join('  '));
  });

  // ── 2~3. 십신 / 오행 ────────────────────────────────────
  head('2. 십신 분포 (十神)');
  const td = r.tenGods.distribution;
  console.log('  ' + r.tenGods.present.map((n) => `${n} ${td[n]}`).join('  ·  '));
  console.log(`  없는 십신 : ${r.tenGods.absent.join(', ') || '없음'}`);
  if (TU) console.log(`  ${WARN} 시주 천간·지지 2글자가 가정값이라 분포가 달라질 수 있습니다.`);

  head('3. 오행 분포 (五行)');
  const fe = r.fiveElements;
  ['목', '화', '토', '금', '수'].forEach((el) => {
    const pct = fe.percentages[el];
    console.log(`  ${el}  ${pad(fe.distribution[el] + '점', 5)} ${pad(pct + '%', 6)} ${'█'.repeat(Math.round(pct / 2))}`);
  });
  console.log(`  최강 ${fe.strongest} / 최약 ${fe.weakest} / 균형도 ${fe.balance}점`);
  console.log(`  (천간·지지에 드러난 글자만 집계합니다 — 0%라도 그 오행이 위 지장간에 있을 수 있습니다)`);
  if (TU) console.log(`  ${WARN} 시주 3점이 가정값에 기반합니다.`);

  // ── 4. 관계 ─────────────────────────────────────────────
  head('4. 지지·천간 관계 (형충회합)');
  const P = (e) => (e.pillarNames || []).join('·');
  // adjacent 는 기둥이 3개 이상이면 null 이다 — 그때는 인접/원격을 말할 수 없으므로 표기하지 않는다
  const adj = (e) => (e.adjacent === true ? ', 인접' : e.adjacent === false ? ', 원격' : '');
  // 화(化) 이설은 줄이 길어 각주로 뺀다. 본문에는 * 만 달고 관계 섹션 끝에 모아 찍는다.
  const tnotes = [];
  const mark = (e) => {
    if (!e.transformNote) return '';
    tnotes.push(`${e.pair.join('')} — ${e.transformNote}`);
    return '*';
  };
  const show = (label, arr, fmt) => {
    console.log(`  ${pad(label, 8)}` + (arr.length ? arr.map((e) => fmt(e) + wt(e.pillars)).join(' | ') : '없음'));
  };
  show('육합', rel.branches['육합'], (e) => `${e.pair.join('')}합→${e.transform}${mark(e)} (${P(e)}${adj(e)})`);
  const grp = (e) => `${e.type} ${e.group}(${e.element}) ${e.members.join('')} ` +
    `(${P(e)}${adj(e)}, 왕지 ${e.centerBranch}=${e.hasCenter ? 'O' : 'X'}, ${e.complete ? '3자 완성' : '2자'})` +
    (e.valid ? '' : ` — 미성립, ${e.missing.join('·')} 들어오면 완성`);
  show('삼합', rel.branches['삼합'], grp);
  show('방합', rel.branches['방합'], grp);
  show('충', rel.branches['충'], (e) => `${e.pair.join('')}충 (${P(e)}${adj(e)})`);
  // 자형은 type 과 alias 가 같은 말이라 중복 표기하지 않는다
  show('형', rel.branches['형'], (e) => `${e.name} ${e.type}${e.complete ? '' : '(부분)'}` +
    `${e.alias && e.alias.indexOf(e.type) !== 0 ? ' ' + e.alias : ''} (${P(e)}${adj(e)})`);
  show('파', rel.branches['파'], (e) => `${e.pair.join('')}파 (${P(e)}${adj(e)})`);
  show('해', rel.branches['해'], (e) => `${e.pair.join('')}해 (${P(e)}${adj(e)})`);
  show('천간합', rel.stems['합'], (e) => `${e.pair.join('')}합→${e.transform}${mark(e)} (${P(e)}${adj(e)}${e.contested ? ', 쟁합' : ''})`);
  show('천간충', rel.stems['충'], (e) => `${e.pair.join('')}충 (${P(e)}${adj(e)})`);
  tnotes.forEach((n) => console.log(`  ${pad('', 8)}* ${n}`));
  console.log(`\n  요약 : 합 ${rel.summary.합} · 충 ${rel.summary.충} · 형 ${rel.summary.형} · 공망 ${rel.summary.공망}`);
  console.log(`  (파·해와 미성립 합은 유파 편차가 있어 위 요약 집계에서 제외됩니다 — 항목 자체는 위에 그대로 있습니다)`);
  if (TU) console.log(`  ${WARN} 표시된 항목은 시주가 걸려 있어 실제 시각에 따라 사라지거나 새로 생길 수 있습니다.`);

  // ── 5. 공망 / 십이운성 / 십이신살 ───────────────────────
  head('5. 공망 · 십이운성 · 십이신살');
  sub('공망 (空亡)');
  console.log(`  ${rel.공망.순} → 공망 지지 ${rel.공망.branches.join('·')}` +
    (rel.공망.hitPillars.length
      ? `  |  해당 기둥: ${rel.공망.hitPillarNames.join('·')}${wt(rel.공망.hitPillars)}`
      : '  |  해당 기둥 없음'));

  sub(`십이운성 (${rel.십이운성.convention})`);
  console.log('  ' + KEYS.map((k) => `${PN[k]} ${rel.십이운성[k]}${TU && k === 'time' ? WARN : ''}`).join('  ·  '));

  const st = rel.신살.일지기준;
  sub(`십이신살 (일지 ${st.기준지지} → ${st.group} ${st.groupChinese})`);
  st.list.forEach((e) => {
    console.log(`  ${pad(e.name + (e.alias ? '(' + e.alias + ')' : ''), 14)}${pad('[' + e.nature + ']', 5)}` +
      `${pad(e.branch, 4)}${e.pillarNames.join('·')}${wt(e.pillars)}`);
  });

  // ── 6. 대운 ─────────────────────────────────────────────
  head('6. 대운 (大運)');
  const lk = r.luck;
  console.log(`  방향 ${lk.direction} · 대운수 ${lk.startAge}세 시작 (다음 절입까지 ${lk.daysToTerm}일 ÷ 3)` +
    (TU ? '  ' + WARN + ' ±1세 오차 가능' : ''));
  // 대운 전환은 생일에 일어나므로 연도가 아니라 생일 기준 날짜 범위로 표기한다
  console.log(`  현재 ${lk.currentAge}세 — ${lk.chinese} ${lk.korean} 대운 (${lk.startDate} ~ ${lk.endDate})` +
    `${lk.tenGod ? '  천간 십신 ' + lk.tenGod : ''}\n`);
  // 십신을 같이 찍는다 — 축약본에 있는 해석 근거는 화면에도 있어야 한다(화면 ⊇ 축약본)
  lk.cycles.forEach((cy) => {
    console.log(`  ${cy.isCurrent ? '▶' : ' '} ${pad(cy.startAge + '~' + cy.endAge + '세', 10)}` +
      `${pad(cy.startDate + '~' + cy.endDate, 25)}${pad(cy.chinese + ' ' + cy.korean, 10)}${cy.tenGod || ''}`);
  });

  // ── 7. 절기 ─────────────────────────────────────────────
  head('7. 절기 기준');
  const so = r.solarTerm;
  console.log(`  사주 연도(입춘 기준) : ${so.sajuYear}`);
  console.log(`  월지 판정 절기       : ${so.currentTerm}  (${so.currentTermKst})`);
  console.log(`  다음 절기            : ${so.nextTerm}  (${so.nextTermKst})`);
  console.log(`  출생 절대시각(UTC)   : ${bi.utcInstant}${TU ? '  ' + WARN + ' 정오 가정' : ''}`);

  console.log('');
  line('═');
  console.log('  ※ 이 엔진은 규칙으로 확정되는 값만 계산합니다.');
  console.log('     신강/신약·용신·성격·직업 등 해석은 위 데이터를 근거로 상위 계층에서 수행합니다.');
  line('═');
}

// ─────────────────────────────────────────────────────────
// CLI
// ─────────────────────────────────────────────────────────

function parseArgs(argv) {
  const pos = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && argv[i - 1] === '--lon'));
  const has = (f) => argv.includes('--' + f);
  const val = (f, d) => { const i = argv.indexOf('--' + f); return i >= 0 ? argv[i + 1] : d; };

  const [y, mo, d] = (pos[0] || '1990-06-15').split('-').map(Number);
  const timeUnknown = has('unknown-time');
  const [h, mi] = (timeUnknown ? '12:00' : (pos[1] || '12:00')).split(':').map(Number);
  const genderPos = timeUnknown ? pos[1] : pos[2];

  return {
    input: {
      calendar: has('lunar') ? 'lunar' : 'solar',
      year: y, month: mo, day: d,
      hour: h, minute: mi || 0,
      isLeapMonth: has('leap'),
      gender: (genderPos || 'M').toUpperCase() === 'F' ? 'F' : 'M',
      longitude: Number(val('lon', 126.9784)),
      dayBoundary: has('zi') ? 'zi' : 'midnight'
    },
    timeUnknown,
    json: has('json')
  };
}

if (require.main === module) {
  const a = parseArgs(process.argv.slice(2));
  saju.init()
    .then(() => {
      const r = saju.calculateSaju(a.input);
      if (r.error) { console.error('오류:', r.error); process.exit(1); }
      if (a.json) console.log(JSON.stringify(r, null, 2));
      else renderReport(r, { timeUnknown: a.timeUnknown });
    })
    .catch((e) => { console.error(e.message); process.exit(1); });
}

module.exports = { renderReport };
