/**
 * 관계 판정 검증 — node relations-test.js
 *
 * 핵심은 "표가 맞는지"를 사람 눈이 아니라 기계로 검산하는 것이다.
 *   · 십이운성: 표에서 뽑은 건록/제왕/묘 자리가 각 천간의 록/왕/묘와 일치하는지
 *     → 음간역행이 잘못되면 여기서 바로 터진다 (음 일간 십신 버그와 동일 지점)
 *   · 공망: 6순(旬) 전부 알려진 값과 대조
 *   · 관계표: 쌍 개수·지지 index 차·전 지지 커버리지
 */

const saju = require('../index.js');
const R = require('../core/saju-relations.js');
const engine = require('../core/saju-engine.js');

const B = engine.EARTHLY_BRANCHES;
const S = engine.HEAVENLY_STEMS;
const PN = { year: '년', month: '월', day: '일', time: '시' };

let failures = 0;
function check(label, ok, detail) {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ' — ' + detail : ''}`);
  if (!ok) failures++;
}

// ─────────────────────────────────────────────────────────
// 1. 십이운성 표 자동 검산
// ─────────────────────────────────────────────────────────
function testLifeStages() {
  console.log('\n[1] 십이운성 표 검산 (음간역행)');

  // 각 천간의 록(祿) 자리 — 이 값은 십이운성과 독립적으로 확정된 상식값이다.
  const LOK = { 갑: '인', 을: '묘', 병: '사', 정: '오', 무: '사', 기: '오', 경: '신', 신: '유', 임: '해', 계: '자' };
  // 제왕 자리
  const WANG = { 갑: '묘', 을: '인', 병: '오', 정: '사', 무: '오', 기: '사', 경: '유', 신: '신', 임: '자', 계: '해' };

  let lokOk = true, wangOk = true;
  const rows = [];
  for (let stem = 0; stem < 10; stem++) {
    const name = S[stem];
    // 표를 돌려 '건록'/'제왕'이 나오는 지지를 역으로 찾는다
    let lokBranch = null, wangBranch = null;
    for (let b = 0; b < 12; b++) {
      const st = R.lifeStageOf(stem, b);
      if (st === '건록') lokBranch = B[b];
      if (st === '제왕') wangBranch = B[b];
    }
    const okL = lokBranch === LOK[name];
    const okW = wangBranch === WANG[name];
    if (!okL) lokOk = false;
    if (!okW) wangOk = false;
    rows.push(`${name}:건록=${lokBranch}${okL ? '' : '(≠' + LOK[name] + ')'} 제왕=${wangBranch}${okW ? '' : '(≠' + WANG[name] + ')'}`);
  }
  console.log('    ' + rows.join('\n    '));
  check('건록 자리가 10천간 록과 전부 일치', lokOk);
  check('제왕 자리가 10천간 왕지와 전부 일치', wangOk);

  // 각 일간마다 12지지에 12단계가 중복 없이 1:1 배정돼야 한다
  let bijection = true;
  for (let stem = 0; stem < 10; stem++) {
    const seen = new Set();
    for (let b = 0; b < 12; b++) seen.add(R.lifeStageOf(stem, b));
    if (seen.size !== 12) bijection = false;
  }
  check('일간별 12지지 → 12단계 1:1 대응', bijection);

  // 음간은 반드시 역행이어야 한다 (양간과 같으면 동생동사로 잘못 구현된 것)
  const yinReverse = [1, 3, 5, 7, 9].every((s) => R.LIFE_STAGE_ORIGIN[s].forward === false);
  const yangForward = [0, 2, 4, 6, 8].every((s) => R.LIFE_STAGE_ORIGIN[s].forward === true);
  check('음간 5개 전부 역행 / 양간 5개 전부 순행', yinReverse && yangForward);
}

// ─────────────────────────────────────────────────────────
// 2. 공망 검산
// ─────────────────────────────────────────────────────────
function testVoid() {
  console.log('\n[2] 공망 검산 (6순 전수)');
  const EXPECT = {
    갑자순: ['술', '해'], 갑술순: ['신', '유'], 갑신순: ['오', '미'],
    갑오순: ['진', '사'], 갑진순: ['인', '묘'], 갑인순: ['자', '축']
  };
  let ok = true;
  const rows = [];
  for (let i = 0; i < 60; i += 10) {
    const stem = i % 10, branch = i % 12;
    const v = R.voidBranchesOf(stem, branch);
    const got = v.branches.map((b) => B[b]);
    const exp = EXPECT[v.sunName];
    const match = exp && got[0] === exp[0] && got[1] === exp[1];
    if (!match) ok = false;
    rows.push(`${S[stem]}${B[branch]}(${v.sunName}) → 공망 ${got.join('')}${match ? '' : ' ≠ ' + exp.join('')}`);
  }
  console.log('    ' + rows.join('\n    '));
  check('6순 공망 전부 일치', ok);

  // 60갑자 전체에서 공망 지지는 항상 그 순에 없는 2글자여야 한다
  let consistent = true;
  for (let i = 0; i < 60; i++) {
    const v = R.voidBranchesOf(i % 10, i % 12);
    const sunStart = Math.floor(i / 10) * 10;
    const inSun = [];
    for (let k = sunStart; k < sunStart + 10; k++) inSun.push(k % 12);
    if (v.branches.some((b) => inSun.indexOf(b) !== -1)) consistent = false;
  }
  check('60갑자 전수 — 공망 지지가 해당 순에 실제로 없음', consistent);
}

// ─────────────────────────────────────────────────────────
// 3. 관계표 구조 검산
// ─────────────────────────────────────────────────────────
function testTables() {
  console.log('\n[3] 관계표 구조 검산');

  check('육합 6쌍', R.SIX_HARMONY.length === 6);
  check('삼합 4국', R.THREE_HARMONY.length === 4);
  check('방합 4국', R.DIRECTION_HARMONY.length === 4);
  check('지지충 6쌍', R.BRANCH_CLASH.length === 6);
  check('파 6쌍', R.BRANCH_DESTRUCTION.length === 6);
  check('해 6쌍', R.BRANCH_HARM.length === 6);
  check('천간합 5쌍', R.STEM_HARMONY.length === 5);
  check('천간충 4쌍 (무·기 제외)', R.STEM_CLASH.length === 4);

  check('지지충은 전부 index 차 6', R.BRANCH_CLASH.every(([a, b]) => Math.abs(a - b) === 6));
  check('천간합은 전부 index 차 5', R.STEM_HARMONY.every((h) => Math.abs(h.a - h.b) === 5));
  check('천간충은 전부 index 차 6', R.STEM_CLASH.every(([a, b]) => Math.abs(a - b) === 6));

  const cover = (pairs) => {
    const s = new Set();
    pairs.forEach((p) => { s.add(p[0]); s.add(p[1]); });
    return s.size === 12;
  };
  check('육합이 12지지를 빠짐없이 덮음', cover(R.SIX_HARMONY.map((h) => [h.a, h.b])));
  check('지지충이 12지지를 빠짐없이 덮음', cover(R.BRANCH_CLASH));
  check('파가 12지지를 빠짐없이 덮음', cover(R.BRANCH_DESTRUCTION));
  check('해가 12지지를 빠짐없이 덮음', cover(R.BRANCH_HARM));

  // 삼합: 구성원 간격 4, 왕지는 자오묘유 중 하나
  const WANGJI = [0, 3, 6, 9];
  check('삼합 구성원 간격 4 + 왕지가 자오묘유',
    R.THREE_HARMONY.every((g) =>
      (g.members[1] - g.members[0] + 12) % 12 === 4 &&
      (g.members[2] - g.members[1] + 12) % 12 === 4 &&
      WANGJI.indexOf(g.center) !== -1));

  // 방합: 연속 3지지, 4국이 12지지를 정확히 분할
  const dirAll = [];
  R.DIRECTION_HARMONY.forEach((g) => g.members.forEach((m) => dirAll.push(m)));
  check('방합 4국이 12지지를 정확히 분할', new Set(dirAll).size === 12 && dirAll.length === 12);

  check('삼형 2조 + 상형 1조 + 자형 4개',
    R.TRIPLE_PUNISH.length === 2 && R.MUTUAL_PUNISH.members.length === 2 && R.SELF_PUNISH.length === 4);
  check('오미합 화(化) = 화, 이설 주석 존재',
    R.SIX_HARMONY[5].transform === '화' && !!R.SIX_HARMONY[5].transformNote,
    R.SIX_HARMONY[5].transformNote);
}

// ─────────────────────────────────────────────────────────
// 3-b. 십이신살 표 검산
// ─────────────────────────────────────────────────────────
function testSinsal() {
  console.log('\n[3-b] 십이신살 표 검산');

  check('12행 x 4열', R.SINSAL_ROWS.length === 12 &&
    Object.keys(R.SINSAL_TABLE).length === 4 &&
    Object.keys(R.SINSAL_TABLE).every((g) => R.SINSAL_TABLE[g].column.length === 12));

  // 각 열이 12지지를 중복 없이 전부 덮어야 한다 (전사 오류 1차 방어)
  check('각 열이 12지지를 중복 없이 전수 커버',
    Object.keys(R.SINSAL_TABLE).every((g) => new Set(R.SINSAL_TABLE[g].column).size === 12));

  // 구조적 검산 — 표를 안 보고 삼합국 성질만으로 나오는 값과 대조한다.
  //   지살 = 생지, 장성살 = 왕지, 화개살 = 고지, 그리고 열은 지지 순으로 연속
  const GROUPS = { 화국: [2, 6, 10], 수국: [8, 0, 4], 금국: [5, 9, 1], 목국: [11, 3, 7] };
  const iOf = (n) => R.SINSAL_ROWS.findIndex((r) => r.name === n);
  let structOk = true, contiguous = true;
  const rows = [];
  Object.keys(GROUPS).forEach((g) => {
    const [birth, king, grave] = GROUPS[g];
    const col = R.SINSAL_TABLE[g].column;
    const ok = col[iOf('지살')] === birth && col[iOf('장성살')] === king && col[iOf('화개살')] === grave;
    if (!ok) structOk = false;
    for (let k = 1; k < 12; k++) {
      if ((col[k] - col[k - 1] + 12) % 12 !== 1) contiguous = false;
    }
    rows.push(`${g}(${R.SINSAL_TABLE[g].chinese}): 지살=${B[col[iOf('지살')]]} 장성살=${B[col[iOf('장성살')]]} 화개살=${B[col[iOf('화개살')]]}${ok ? '' : ' ← 불일치'}`);
  });
  console.log('    ' + rows.join('\n    '));
  check('지살=생지 / 장성살=왕지 / 화개살=고지 (4국 전부)', structOk);
  check('각 열이 지지 순서대로 연속 배열', contiguous);

  // 일지 자신은 반드시 지살·장성살·화개살 중 하나 (12지지 전수)
  let selfOk = true;
  const selfRows = [];
  for (let b = 0; b < 12; b++) {
    const s = R.sinsalOf(b, b);
    if (['지살', '장성살', '화개살'].indexOf(s) === -1) selfOk = false;
    selfRows.push(`${B[b]}→${s}`);
  }
  console.log('    일지 자신: ' + selfRows.join(' '));
  check('일지 자신은 항상 지살/장성살/화개살 (12지지 전수)', selfOk);

  // 인신사해=지살, 자오묘유=장성살, 진술축미=화개살
  const expectSelf = (b) => ([2, 8, 5, 11].includes(b) ? '지살' : [0, 6, 3, 9].includes(b) ? '장성살' : '화개살');
  check('생지=지살 / 왕지=장성살 / 고지=화개살 배정 일치',
    [...Array(12).keys()].every((b) => R.sinsalOf(b, b) === expectSelf(b)));

  check('길신 태그는 장성살·반안살 2개뿐',
    R.SINSAL_ROWS.filter((r) => r.nature === '길').map((r) => r.name).join(',') === '장성살,반안살');

  // 지정된 표와 1:1 대조 (전사 오류 최종 방어)
  const SPEC = {
    겁살: ['해', '사', '인', '신'], 재살: ['자', '오', '묘', '유'], 천살: ['축', '미', '진', '술'],
    지살: ['인', '신', '사', '해'], 연살: ['묘', '유', '오', '자'], 월살: ['진', '술', '미', '축'],
    망신살: ['사', '해', '신', '인'], 장성살: ['오', '자', '유', '묘'], 반안살: ['미', '축', '술', '진'],
    역마살: ['신', '인', '해', '사'], 육해살: ['유', '묘', '자', '오'], 화개살: ['술', '진', '축', '미']
  };
  const ORDER = ['화국', '수국', '금국', '목국']; // 寅午戌 申子辰 巳酉丑 亥卯未
  let specOk = true;
  R.SINSAL_ROWS.forEach((row, ri) => {
    ORDER.forEach((g, gi) => {
      if (B[R.SINSAL_TABLE[g].column[ri]] !== SPEC[row.name][gi]) specOk = false;
    });
  });
  check('지정된 12x4 표와 48칸 전부 일치', specOk);
}

// ─────────────────────────────────────────────────────────
// 3-c. 삼합·방합 성립 규칙 — 4국 전수
// ─────────────────────────────────────────────────────────
function testGroupHarmony() {
  console.log('\n[3-c] 삼합·방합 성립 규칙 (4국 전수)');

  const bi = (n) => B.indexOf(n);
  // [생지, 왕지, 고지] — 방합은 [첫, 왕지, 끝]
  const SAM = { 수국: ['신', '자', '진'], 목국: ['해', '묘', '미'], 화국: ['인', '오', '술'], 금국: ['사', '유', '축'] };
  const BANG = { 목방: ['인', '묘', '진'], 화방: ['사', '오', '미'], 금방: ['신', '유', '술'], 수방: ['해', '자', '축'] };

  // 대상 지지들만 넣은 원국을 만들어 해당 그룹 항목을 뽑는다
  const probe = (kind, group, picks) => {
    const branches = picks.map(bi);
    while (branches.length < 4) branches.push(branches[0]); // 남는 자리는 중복으로 채움
    const pillars = {};
    ['year', 'month', 'day', 'time'].forEach((k, i) => { pillars[k] = { stem: 0, branch: branches[i] }; });
    const rel = R.analyzeRelations({ pillars });
    return rel.branches[kind].find((e) => e.group === group) || null;
  };

  const run = (kind, table, labels) => {
    let ok = true;
    const rows = [];
    Object.keys(table).forEach((g) => {
      const [birth, king, grave] = table[g];
      const cases = [
        ['3글자',        [birth, king, grave], labels.full,    true,  []],
        ['왕지+생지',    [king, birth],        labels.half,    true,  [grave]],
        ['왕지+고지',    [king, grave],        labels.half,    true,  [birth]],
        ['생지+고지',    [birth, grave],       labels.invalid, false, [king]]
      ];
      cases.forEach(([label, picks, expType, expValid, expMissing]) => {
        const e = probe(kind, g, picks);
        const good = e && e.type === expType && e.valid === expValid &&
          e.missing.join('') === expMissing.join('');
        if (!good) ok = false;
        if (label === '생지+고지') {
          rows.push(`${g} ${picks.join('+')} → ${e ? e.type : '없음'} valid=${e ? e.valid : '-'} missing=[${e ? e.missing.join(',') : ''}]${good ? '' : ' ← 불일치'}`);
        }
      });
    });
    console.log('    ' + rows.join('\n    '));
    return ok;
  };

  console.log('   삼합 — 왕지 없는 조합:');
  const samOk = run('삼합', SAM, { full: '삼합', half: '반합', invalid: '가합' });
  check('삼합 4국 x 4케이스 라벨/valid/missing 일치', samOk);

  console.log('   방합 — 왕지 없는 조합:');
  const bangOk = run('방합', BANG, { full: '방합', half: '반방합', invalid: '미성립' });
  check('방합 4국 x 4케이스 라벨/valid/missing 일치', bangOk);

  // 회귀 방어 — 왕지 없는 조합이 '반합'/'반방합' 으로 잡히면 안 된다
  let noFalseHalf = true;
  [['삼합', SAM, '반합'], ['방합', BANG, '반방합']].forEach(([kind, table, halfLabel]) => {
    Object.keys(table).forEach((g) => {
      const [birth, , grave] = table[g];
      const e = probe(kind, g, [birth, grave]);
      if (!e || e.type === halfLabel || e.valid === true) noFalseHalf = false;
    });
  });
  check('왕지 없는 2글자가 반합/반방합으로 잡히지 않음 (8국 전수)', noFalseHalf);

  // 방합에도 hasCenter 필드가 있어야 한다 (삼합과 스키마 통일)
  const sample = probe('방합', '화방', ['사', '미']);
  check('방합 항목에 hasCenter 필드 존재', sample && typeof sample.hasCenter === 'boolean',
    sample ? `hasCenter=${sample.hasCenter}` : '항목 없음');

  // _note 에 지침이 들어있는지
  const note = R.analyzeRelations({
    pillars: { year: { stem: 0, branch: 0 }, month: { stem: 0, branch: 1 }, day: { stem: 0, branch: 2 }, time: { stem: 0, branch: 3 } }
  })._note;
  check('_note 에 valid:false 취급 지침 포함',
    /valid:false/.test(note) && /해석에 합으로 반영하지 말|반영하지 말 것/.test(note) && /대운·세운/.test(note));
}

// ─────────────────────────────────────────────────────────
// 4. 실제 사주 판정
// ─────────────────────────────────────────────────────────
function dumpRelations(title, input) {
  console.log(`\n[${title}]`);
  const r = saju.calculateSaju(input);
  if (r.error) { check(title, false, r.error); return null; }

  const rel = r.relations;
  const bs = Object.keys(r.pillars).map((k) => engine.EARTHLY_BRANCHES[r.pillars[k].branch]).join(' ');
  console.log('  ', r.sajuString, ` (지지: ${bs})  일간 ${S[r.dayMaster]}`);

  const show = (label, arr, fmt) => {
    if (!arr.length) return;
    console.log(`   ${label}: ` + arr.map(fmt).join(' | '));
  };
  const P = (e) => (e.pillarNames || []).join('·');

  show('육합', rel.branches['육합'], (e) => `${e.pair.join('')}합${e.transform}(${P(e)}${e.adjacent ? ',인접' : ''})`);
  const grp = (e) => `${e.type} ${e.group} ${e.members.join('')}(${P(e)}${e.hasCenter ? ',왕지O' : ',왕지X'})` +
    (e.valid ? '' : ` [미성립, ${e.missing.join('')} 필요]`);
  show('삼합', rel.branches['삼합'], grp);
  show('방합', rel.branches['방합'], grp);
  show('충  ', rel.branches['충'], (e) => `${e.pair.join('')}충(${P(e)}${e.adjacent ? ',인접' : ',원격'})`);
  show('형  ', rel.branches['형'], (e) => `${e.name} ${e.type}${e.complete ? '' : '(부분)'}(${P(e)})`);
  show('파  ', rel.branches['파'], (e) => `${e.pair.join('')}파(${P(e)})`);
  show('해  ', rel.branches['해'], (e) => `${e.pair.join('')}해(${P(e)})`);
  show('천간합', rel.stems['합'], (e) => `${e.pair.join('')}합${e.transform}(${P(e)}${e.contested ? ',쟁합' : ''})`);
  show('천간충', rel.stems['충'], (e) => `${e.pair.join('')}충(${P(e)})`);

  console.log(`   공망: ${rel.공망.순} → ${rel.공망.branches.join('')}` +
    (rel.공망.hitPillars.length ? ` / 해당: ${rel.공망.hitPillarNames.join('·')}` : ' / 해당 없음'));
  console.log(`   십이운성(${rel.십이운성.convention}): 년 ${rel.십이운성.year} · 월 ${rel.십이운성.month} · 일 ${rel.십이운성.day} · 시 ${rel.십이운성.time}`);

  const st = rel.신살.일지기준;
  if (st) {
    console.log(`   십이신살(일지 ${st.기준지지} → ${st.group} ${st.groupChinese}):`);
    console.log('     ' + st.list.map((e) =>
      `${e.name}[${e.nature}] ${e.branch}(${e.pillarNames.join('·')})`).join(' | '));
    console.log('     기둥별: ' + ['year', 'month', 'day', 'time']
      .map((k) => `${PN[k]} ${st.byPillar[k]}`).join(' · '));
  }
  console.log(`   summary: ${JSON.stringify(rel.summary)}`);
  return r;
}

async function main() {
  console.log('='.repeat(72));
  console.log('형충회합 / 천간합충 / 공망 / 십이운성 검증');
  console.log('='.repeat(72));

  testLifeStages();
  testVoid();
  testTables();
  testSinsal();
  testGroupHarmony();

  await saju.init();

  console.log('\n[4] 실제 사주 판정');

  const a = dumpRelations('양력 1990-06-15 12:00 서울 (남)', {
    calendar: 'solar', year: 1990, month: 6, day: 15, hour: 12, minute: 0, gender: 'M'
  });
  // 오가 3개 → 자형, 갑경 천간충
  check('오오오 자형 검출', a.relations.branches['형'].some((e) => e.type === '자형' && e.name === '오오'));
  check('갑경 천간충 검출', a.relations.stems['충'].some((e) => e.pair.join('') === '경갑' || e.pair.join('') === '갑경'));

  const b = dumpRelations('음력 2033 윤11월 1일 12:00 서울 (남)', {
    calendar: 'lunar', year: 2033, month: 11, day: 1, isLeapMonth: true, hour: 12, minute: 0, gender: 'M'
  });
  // 축자미오 → 자축합·오미합 / 축미충·자오충 / 축술미 부분삼형 / 축오해·자미해
  check('자축합 검출', b.relations.branches['육합'].some((e) => e.pair.sort().join('') === ['자', '축'].sort().join('')));
  check('오미합 검출 (transform=화)', b.relations.branches['육합'].some((e) => e.transform === '화' && e.transformNote));
  check('축미충 + 자오충 2건', b.relations.branches['충'].length === 2);
  check('축술미 부분 삼형 검출', b.relations.branches['형'].some((e) => e.name === '축술미' && e.complete === false));
  check('정계 천간충 검출', b.relations.stems['충'].some((e) => e.pair.indexOf('정') !== -1 && e.pair.indexOf('계') !== -1));
  check('일간 정 + 시지 오 → 건록', b.relations.십이운성.time === '건록');

  // ── 지정 검증 케이스: 일지 未(해묘미 목국) / 원국 축(년) 자(월) 미(일) 오(시) ──
  const st = b.relations.신살.일지기준;
  check('기준 그룹 = 목국(亥卯未)', st.group === '목국' && st.groupChinese === '亥卯未');
  check('년지 축 = 월살',      st.byPillar.year === '월살',   st.byPillar.year);
  check('월지 자 = 연살(도화)', st.byPillar.month === '연살',  st.byPillar.month);
  check('일지 미 = 화개살',    st.byPillar.day === '화개살',  st.byPillar.day);
  check('시지 오 = 육해살',    st.byPillar.time === '육해살', st.byPillar.time);
  check('신살 4개 전부 검출 (기존 2개 → 4개)', st.list.length === 4,
    st.list.map((e) => e.name).join(','));
  check('네 기둥 모두 신살 배정됨', Object.keys(st.byPillar).length === 4);
  check('길신 태그 없음 (장성·반안 미포함 사주)',
    st.list.every((e) => e.nature === '흉'));
  // 파·해는 실제로 검출됐지만(branches 에 존재) summary 집계에는 들어가지 않아야 한다
  // summary 가 valid:false 로 부풀지 않는지 (사 미 자 묘 — 화방 미성립 + 목국 반합)
  const probe = R.analyzeRelations({
    pillars: {
      year: { stem: 0, branch: 5 }, month: { stem: 0, branch: 7 },
      day: { stem: 0, branch: 0 }, time: { stem: 0, branch: 3 }
    }
  });
  const bang = probe.branches['방합'].find((e) => e.group === '화방');
  const sam = probe.branches['삼합'].find((e) => e.group === '목국');
  check('사+미(왕지 오 없음) → 미성립', bang && bang.type === '미성립' && bang.valid === false,
    bang ? `${bang.type} valid=${bang.valid} missing=[${bang.missing}]` : '없음');
  check('묘+미(왕지 묘 있음) → 반합 유지', sam && sam.type === '반합' && sam.valid === true);
  check('summary.합 이 미성립을 세지 않음 (1이어야 함)', probe.summary.합 === 1, `합=${probe.summary.합}`);

  check('파·해가 branches 에는 존재',
    b.relations.branches['해'].length === 2);
  check('파·해가 summary 키에 없음',
    Object.keys(b.relations.summary).sort().join(',') === '공망,충,합,형',
    Object.keys(b.relations.summary).join(','));
  check('summary.충 = 지지충 2 + 천간충 1', b.relations.summary.충 === 3);

  // ── 5. 엔진 출력 불변 확인 (순수 additive 인지) ──
  console.log('\n[5] 엔진 출력 불변성');
  const withRel = saju.calculateSaju({ calendar: 'solar', year: 1985, month: 3, day: 20, hour: 7, gender: 'F' });
  const without = saju.calculateSaju({ calendar: 'solar', year: 1985, month: 3, day: 20, hour: 7, gender: 'F', includeRelations: false });
  const stripped = Object.assign({}, withRel);
  delete stripped.relations;
  check('relations 제외 시 기존 출력과 완전 동일',
    JSON.stringify(stripped) === JSON.stringify(without));
  check('includeRelations:false 면 relations 미부착', without.relations === undefined);

  // ── 5-b. 대운 만 나이 / 쌍 표기 순서 ────────────────────
  console.log('\n[5-b] 대운 만 나이 보정');
  // 2001-10-23 생. 생일 전/당일/후로 대운 구간이 바뀌어야 한다.
  const birth = { calendar: 'solar', year: 2001, month: 10, day: 23, hour: 23, minute: 0, gender: 'M' };
  const at = (iso) => saju.calculateSaju({ ...birth, _today: new Date(iso + 'T12:00:00Z') }).luck;

  const before = at('2026-07-31');   // 생일 전
  const dayBefore = at('2026-10-22');
  const onDay = at('2026-10-23');    // 생일 당일
  const after = at('2026-12-01');

  console.log(`    2026-07-31 → 만 ${before.currentAge}세 / ${before.korean} (${before.cycles[before.currentPeriod].startAge}~${before.cycles[before.currentPeriod].endAge}세)`);
  console.log(`    2026-10-22 → 만 ${dayBefore.currentAge}세 / ${dayBefore.korean}`);
  console.log(`    2026-10-23 → 만 ${onDay.currentAge}세 / ${onDay.korean}`);
  console.log(`    2026-12-01 → 만 ${after.currentAge}세 / ${after.korean}`);

  check('생일 전 → 만 24세', before.currentAge === 24, String(before.currentAge));
  check('생일 전날 → 만 24세', dayBefore.currentAge === 24, String(dayBefore.currentAge));
  check('생일 당일 → 만 25세', onDay.currentAge === 25, String(onDay.currentAge));
  check('생일 전에는 병신 대운(15~24세) 유지', before.korean === '병신' && before.currentPeriod === 1,
    `${before.korean} period ${before.currentPeriod}`);
  check('생일 지나면 을미 대운(25~34세)으로 전환', onDay.korean === '을미' && onDay.currentPeriod === 2,
    `${onDay.korean} period ${onDay.currentPeriod}`);
  check('isCurrent 플래그도 같이 이동',
    before.cycles[1].isCurrent === true && before.cycles[2].isCurrent === false &&
    onDay.cycles[2].isCurrent === true && onDay.cycles[1].isCurrent === false);
  check('ageBasis 표기', before.ageBasis === '만 나이 (생일 경과 반영)');
  check('current 간지가 해당 cycle 과 일치',
    before.korean === before.cycles[before.currentPeriod].korean &&
    before.startYear === before.cycles[before.currentPeriod].startYear);
  // 1월 1일생은 보정이 걸리면 안 된다 (연도차와 만 나이가 같음)
  const jan1 = saju.calculateSaju({
    calendar: 'solar', year: 2000, month: 1, day: 1, hour: 12, gender: 'M',
    _today: new Date('2026-07-31T12:00:00Z')
  }).luck;
  check('1월 1일생은 연도차 그대로 (만 26세)', jan1.currentAge === 26, String(jan1.currentAge));

  console.log('\n[5-b2] 대운 날짜 범위 (생일 기준)');
  before.cycles.slice(0, 3).forEach((c) =>
    console.log(`    ${c.startAge}~${c.endAge}세  ${c.startDate}~${c.endDate}  ${c.korean}`));
  check('첫 구간이 생일 + 대운수', before.cycles[0].startDate === '2006-10-23',
    before.cycles[0].startDate);
  check('구간 끝은 다음 생일 전날', before.cycles[0].endDate === '2016-10-22',
    before.cycles[0].endDate);
  check('현재 구간이 오늘(2026-07-31)을 포함',
    before.startDate <= '2026-07-31' && '2026-07-31' <= before.endDate,
    `${before.startDate} ~ ${before.endDate}`);
  check('구간끼리 빈틈·겹침 없음 (8주기 연속)',
    before.cycles.every((c, i) => {
      if (i === 0) return true;
      const prevEnd = new Date(before.cycles[i - 1].endDate + 'T00:00:00Z');
      return new Date(prevEnd.getTime() + 86400000).toISOString().slice(0, 10) === c.startDate;
    }));

  // 2월 29일생 — 비윤년에는 2/28 로 맞춰져야 한다 (3/1 로 밀리면 안 됨)
  const leapBorn = saju.calculateSaju({
    calendar: 'solar', year: 2000, month: 2, day: 29, hour: 12, gender: 'M',
    _today: new Date('2026-07-31T12:00:00Z')
  }).luck;
  console.log(`    2000-02-29생 → 첫 구간 ${leapBorn.cycles[0].startDate}~${leapBorn.cycles[0].endDate}`);
  check('2/29생 날짜가 3/1 로 밀리지 않음',
    leapBorn.cycles.every((c) => !c.startDate.endsWith('-03-01') && !c.endDate.endsWith('-03-01')),
    leapBorn.cycles.map((c) => c.startDate).join(','));
  check('2/29생도 구간 연속성 유지',
    leapBorn.cycles.every((c, i) => {
      if (i === 0) return true;
      const prevEnd = new Date(leapBorn.cycles[i - 1].endDate + 'T00:00:00Z');
      return new Date(prevEnd.getTime() + 86400000).toISOString().slice(0, 10) === c.startDate;
    }));

  // ── 5-b3. 대운 천간 십신 (sajuApi 가 붙인다 — 엔진은 안 건드린다) ──
  console.log('\n[5-b3] 대운 천간 십신');
  const luckSrc = saju.calculateSaju({ ...birth, _today: new Date('2026-07-31T12:00:00Z') });
  const dmIdx = luckSrc.dayMaster;
  console.log(`    일간 ${engine.HEAVENLY_STEMS[dmIdx]} → ` +
    luckSrc.luck.cycles.map((c) => `${c.korean}(${c.tenGod})`).join(' → '));
  // 십신 계산을 테스트에서 재구현하지 않고 엔진 함수로 검산한다
  check('8주기 전부 tenGod 이 engine.tenGodOf 와 일치',
    luckSrc.luck.cycles.every((c) => c.tenGod === engine.tenGodOf(dmIdx, c.stem).name),
    luckSrc.luck.cycles.map((c) => c.tenGod).join(','));
  check('현재 대운 tenGod 이 해당 cycle 과 일치',
    luckSrc.luck.tenGod === luckSrc.luck.cycles[luckSrc.luck.currentPeriod].tenGod,
    luckSrc.luck.tenGod);
  // 대운 천간은 월간에서 ±1 씩 연속하므로 십신도 고정 순환의 한 구간이 된다.
  // 역행이면 인성→관성→재성→식상→비겁 방향으로만 흐른다.
  check('일간 기(己) 역행 → 편인·정인·편관·정관·편재·정재·식신·상관',
    luckSrc.luck.cycles.map((c) => c.tenGod).join(',') ===
    '편인,정인,편관,정관,편재,정재,식신,상관',
    luckSrc.luck.cycles.map((c) => c.tenGod).join(','));

  console.log('\n[5-c] 쌍 표기 순서 (관례 순)');
  const ord = saju.calculateSaju(birth).relations;
  check('천간충이 을신충 (신을충 아님)',
    ord.stems['충'].some((e) => e.pair.join('') === '을신'),
    ord.stems['충'].map((e) => e.pair.join('')).join(','));
  const ordB = b.relations;   // 축 자 미 오
  check('육합이 자축합·오미합 (축자·미오 아님)',
    ordB.branches['육합'].map((e) => e.pair.join('')).sort().join(',') === '오미,자축',
    ordB.branches['육합'].map((e) => e.pair.join('')).join(','));
  check('지지충이 자오충·축미충',
    ordB.branches['충'].map((e) => e.pair.join('')).sort().join(',') === '자오,축미',
    ordB.branches['충'].map((e) => e.pair.join('')).join(','));
  check('천간충 정계충 (계정충 아님)',
    ordB.stems['충'].some((e) => e.pair.join('') === '정계'),
    ordB.stems['충'].map((e) => e.pair.join('')).join(','));
  // pair 를 뒤집었으면 pillarNames 도 같이 뒤집혀야 한다
  const yb = ord.stems['충'].find((e) => e.pair.join('') === '을신');
  check('pair 재정렬 시 pillarNames 도 짝 유지 (을=시주, 신=년주)',
    yb && yb.pillarNames[0] === '시주' && yb.pillarNames[1] === '년주',
    yb ? yb.pillarNames.join('·') : '없음');

  // ── 6. LLM 축약본 변환 ──────────────────────────────────
  console.log('\n[6] LLM 축약본 (toLlmSummary)');
  const { toLlmSummary } = require('../output/toLlmSummary.js');
  // 2001-10-23 23:00 서울 — 가합(삼합)·미성립(방합)이 동시에 잡히고 시지가 자→해로 바뀌는 케이스
  const src = saju.calculateSaju({
    calendar: 'solar', year: 2001, month: 10, day: 23, hour: 23, minute: 0,
    gender: 'M', longitude: 126.9784
  });
  const sm = toLlmSummary(src, { name: '테스트', birthplace: '서울', timeUnknown: false });

  check('목표 스키마 최상위 키 일치',
    Object.keys(sm).join(',') ===
    'meta,input,sajuString,dayMaster,pillars,tenGods,fiveElements,relations,sinsal,luck,solarTerm,trueSolarTimeNote,_designNote',
    Object.keys(sm).join(','));

  // 제거 대상이 한 군데도 안 남아야 한다
  const paths = [];
  (function walk(o, pre) {
    if (o === null || typeof o !== 'object') return;
    if (Array.isArray(o)) return o.forEach((v) => walk(v, pre + '[]'));
    for (const k of Object.keys(o)) { paths.push([k, o[k]]); walk(o[k], pre + '.' + k); }
  })(sm, '');
  const BANNED = ['generatedAt', 'note', 'correction', 'utcInstant', 'currentTermKst', 'nextTermKst',
    'birthInfo', 'trueSolarTime', 'dstApplied', 'totalShiftMin', 'preStandardTime',
    '년지기준', 'startYear', 'endYear', 'hitPillars', 'currentTerm'];
  const leaked = BANNED.filter((b) => paths.some(([k]) => k === b));
  check('제거 대상 필드 전부 제거됨', leaked.length === 0, leaked.join(',') || '없음');
  check('stem/branch 숫자 인덱스 없음',
    !paths.some(([k, v]) => (k === 'stem' || k === 'branch') && typeof v === 'number'));

  // 삼합/방합 플래그가 원본 그대로 옮겨졌는지 — 방금 고친 부분이라 특히 중요
  const R2 = src.relations;
  const FLAGS = ['type', 'valid', 'complete', 'hasCenter', 'group', 'element', 'centerBranch', 'missing', 'members', 'pillarNames', 'adjacent'];
  let flagOk = true;
  ['삼합', '방합'].forEach((k) => {
    const o = R2.branches[k], s = sm.relations[k];
    if (o.length !== s.length) flagOk = false;
    o.forEach((oe, i) => FLAGS.forEach((f) => {
      if (JSON.stringify(oe[f]) !== JSON.stringify(s[i][f])) flagOk = false;
    }));
  });
  check('삼합·방합 플래그 11종 원본과 완전 일치 (valid/missing/hasCenter 포함)', flagOk);

  const invalid = [...sm.relations['삼합'], ...sm.relations['방합']].filter((e) => e.valid === false);
  check('가합·미성립 항목이 배열에 남아있음', invalid.length === 2,
    invalid.map((e) => `${e.type} ${e.group}(missing ${e.missing.join('')})`).join(', '));
  check('가합·미성립은 summary.합 에서 제외', sm.relations.summary.합 === 0, `합=${sm.relations.summary.합}`);
  check('파·해는 배열에 유지', Array.isArray(sm.relations['파']) && Array.isArray(sm.relations['해']));
  check('relations 항목에 pillars(내부키) 없음',
    !Object.values(sm.relations).some((v) => Array.isArray(v) && v.some((e) => e.pillars)));

  check('축약본 cycles 에 날짜 범위 포함',
    sm.luck.cycles.every((c) => /^\d{4}-\d{2}-\d{2}~\d{4}-\d{2}-\d{2}$/.test(c.dates)),
    sm.luck.cycles[0].dates);
  check('축약본 current 가 cycles 와 같은 필드 모양 (range/dates/ganji)',
    /^\d+~\d+세$/.test(sm.luck.current.range) &&
    /^\d{4}-\d{2}-\d{2}~\d{4}-\d{2}-\d{2}$/.test(sm.luck.current.dates),
    `range="${sm.luck.current.range}" dates="${sm.luck.current.dates}"`);
  check('current.dates 가 해당 cycle 의 dates 와 일치',
    sm.luck.current.dates === sm.luck.cycles[src.luck.currentPeriod].dates,
    sm.luck.current.dates);
  check('축약본 cycles 의 tenGod 이 원본과 완전 일치',
    sm.luck.cycles.every((c, i) => c.tenGod === src.luck.cycles[i].tenGod) &&
    sm.luck.cycles.every((c) => !!c.tenGod),
    sm.luck.cycles.map((c) => c.tenGod).join(','));
  check('축약본 current.tenGod 이 해당 cycle 과 일치',
    sm.luck.current.tenGod === sm.luck.cycles[src.luck.currentPeriod].tenGod,
    sm.luck.current.tenGod);
  check('축약본에 startYear/endYear 미포함',
    !paths.some(([k]) => k === 'startYear' || k === 'endYear'));

  check('trueSolarTimeNote 가 시지 변화를 명시', /자시가 아닌 해시로 확정/.test(sm.trueSolarTimeNote),
    sm.trueSolarTimeNote);
  check('_designNote 고정 문구 포함', /직접 수행하라/.test(sm._designNote));
  check('dayMaster 가 이름(한자, 오행) 형식', /^.\(.+, .\)$/.test(sm.dayMaster), sm.dayMaster);

  // 시각 미상이면 노트가 바뀌어야 한다
  const smU = toLlmSummary(src, { name: 'x', birthplace: '서울', timeUnknown: true });
  check('시각 미상 시 노트·input.time 반영',
    /미상/.test(smU.trueSolarTimeNote) && smU.input.time === '미상' && smU.meta.timeUnknown === true);

  // 음력 입력이면 윤달·양력환산이 보존돼야 한다
  const srcL = saju.calculateSaju({
    calendar: 'lunar', year: 2033, month: 11, day: 1, isLeapMonth: true, hour: 12, gender: 'M'
  });
  const smL = toLlmSummary(srcL, { name: 'x', birthplace: '서울', timeUnknown: false });
  check('음력 입력 시 isLeapMonth·solarDate 보존',
    smL.input.isLeapMonth === true && smL.input.solarDate === '2033-12-22',
    `${smL.input.date} 윤달=${smL.input.isLeapMonth} → ${smL.input.solarDate}`);

  console.log('\n' + '='.repeat(72));
  console.log(failures === 0 ? '전체 통과' : `실패 ${failures}건`);
  console.log('='.repeat(72));
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => { console.error('중단:', e); process.exit(1); });
