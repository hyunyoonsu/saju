/**
 * 웹 ↔ CLI 결과 일치 검증 — node test/web-parity-test.js
 *
 * 웹 어댑터(lib/serverSaju.ts)가 기존 엔진을 **그대로** 부르고 있는지 확인한다.
 * 같은 입력이면 웹이 저장하는 축약본과 CLI 가 만드는 축약본이 **완전히 같아야** 한다.
 * 한 글자라도 다르면 어댑터가 무언가를 다시 구현하거나 값을 바꿔치기하고 있는 것이다.
 *
 * 실행 전 웹 서버가 떠 있어야 한다:
 *   npm run build && npm start      (또는 npm run dev)
 *   node test/web-parity-test.js    [--base http://localhost:3000]
 *
 * 비교에서 제외하는 것은 **저장 id 뿐**이다(웹은 불투명 id, CLI 는 이름 기반 파일명).
 * 계산 결과·축약 내용은 전부 대조한다.
 */

'use strict';

const saju = require('../index.js');
const { toLlmSummary } = require('../output/toLlmSummary.js');

const argv = process.argv.slice(2);
const baseArg = argv.indexOf('--base');
const BASE = (baseArg >= 0 && argv[baseArg + 1]) || process.env.SAJU_WEB_BASE || 'http://localhost:3000';

const SEOUL = 126.9784;   // lib/cities.ts 의 서울 경도와 같아야 한다

let pass = 0, fail = 0;

function check(label, cond, detail) {
  if (cond) { pass++; console.log(`  PASS  ${label}${detail ? ' — ' + detail : ''}`); }
  else { fail++; console.log(`  FAIL  ${label}${detail ? ' — ' + detail : ''}`); }
}

/**
 * 검증 케이스 — 웹 폼 입력(web)과, 그것이 만들어야 하는 엔진 입력(cli)을 짝지어 둔다.
 * cli 쪽을 손으로 적는 것이 핵심이다. 어댑터가 변환을 틀리면 여기서 드러난다.
 */
const CASES = [
  {
    label: '양력 · 시각 있음 · 남성',
    web: { name: '대조1', calendar: 'solar', year: 1990, month: 6, day: 15, hour: 14, minute: 30, gender: 'M', birthplace: '서울' },
    cli: { calendar: 'solar', year: 1990, month: 6, day: 15, isLeapMonth: false, hour: 14, minute: 30, gender: 'M', longitude: SEOUL },
    timeUnknown: false
  },
  {
    label: '양력 · 시각 미상 (정오 가정)',
    web: { name: '대조2', calendar: 'solar', year: 1990, month: 6, day: 15, timeUnknown: true, gender: 'M', birthplace: '서울' },
    cli: { calendar: 'solar', year: 1990, month: 6, day: 15, isLeapMonth: false, hour: 12, minute: 0, gender: 'M', longitude: SEOUL },
    timeUnknown: true
  },
  {
    label: '여성 (대운 방향이 반대)',
    web: { name: '대조3', calendar: 'solar', year: 1990, month: 6, day: 15, hour: 14, minute: 30, gender: 'F', birthplace: '서울' },
    cli: { calendar: 'solar', year: 1990, month: 6, day: 15, isLeapMonth: false, hour: 14, minute: 30, gender: 'F', longitude: SEOUL },
    timeUnknown: false
  },
  {
    label: '음력 윤달',
    web: { name: '대조4', calendar: 'lunar', year: 2033, month: 11, day: 1, isLeapMonth: true, hour: 12, minute: 0, gender: 'M', birthplace: '서울' },
    cli: { calendar: 'lunar', year: 2033, month: 11, day: 1, isLeapMonth: true, hour: 12, minute: 0, gender: 'M', longitude: SEOUL },
    timeUnknown: false
  },
  {
    label: '진태양시가 시지를 바꾸는 경계 (23:00 · 성남)',
    web: { name: '대조5', calendar: 'solar', year: 2001, month: 10, day: 23, hour: 23, minute: 0, gender: 'M', birthplace: '성남' },
    cli: { calendar: 'solar', year: 2001, month: 10, day: 23, isLeapMonth: false, hour: 23, minute: 0, gender: 'M', longitude: 127.1378 },
    timeUnknown: false
  },
  {
    label: '서울 아닌 지역 (경도 반영 확인 · 부산)',
    web: { name: '대조6', calendar: 'solar', year: 1975, month: 3, day: 8, hour: 5, minute: 10, gender: 'F', birthplace: '부산' },
    cli: { calendar: 'solar', year: 1975, month: 3, day: 8, isLeapMonth: false, hour: 5, minute: 10, gender: 'F', longitude: 129.0300 },
    timeUnknown: false
  }
];

/** 두 객체의 첫 번째 차이 지점을 경로와 함께 찾아 준다 */
function firstDiff(a, b, path = '') {
  if (a === b) return null;
  if (typeof a !== typeof b || a === null || b === null) {
    return `${path || '(root)'}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`;
  }
  if (typeof a !== 'object') return `${path}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`;

  if (Array.isArray(a) !== Array.isArray(b)) return `${path}: 배열 여부가 다릅니다`;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return `${path}: 길이 ${a.length} ≠ ${b.length}`;
    for (let i = 0; i < a.length; i++) {
      const d = firstDiff(a[i], b[i], `${path}[${i}]`);
      if (d) return d;
    }
    return null;
  }

  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
  for (const k of keys) {
    if (!(k in a)) return `${path}.${k}: 웹에만 있음`;
    if (!(k in b)) return `${path}.${k}: CLI에만 있음`;
    const d = firstDiff(a[k], b[k], `${path}.${k}`);
    if (d) return d;
  }
  return null;
}

async function main() {
  await saju.init();

  console.log('\n' + '='.repeat(72));
  console.log('웹 ↔ CLI 결과 일치 검증');
  console.log('='.repeat(72));
  console.log(`대상 서버: ${BASE}\n`);

  // 서버가 떠 있는지 먼저 확인 — 안 떠 있으면 이유를 분명히 알려 준다
  try {
    const ping = await fetch(`${BASE}/api/result/__ping__`);
    if (ping.status !== 400 && ping.status !== 404) {
      throw new Error(`예상치 못한 응답: HTTP ${ping.status}`);
    }
  } catch (e) {
    console.error(`서버에 연결할 수 없습니다 (${BASE}).`);
    console.error('  → 다른 터미널에서 `npm run build && npm start` 또는 `npm run dev` 를 먼저 실행하세요.');
    console.error(`  (${e.message})`);
    process.exit(1);
  }

  for (const c of CASES) {
    console.log(`[${c.label}]`);

    // ── CLI 경로: 기존 모듈 직접 호출 ──
    const cliResult = saju.calculateSaju(c.cli);
    if (cliResult.error) {
      check(c.label, false, `CLI 계산 실패: ${cliResult.error}`);
      continue;
    }
    const cliSummary = toLlmSummary(cliResult, {
      name: c.web.name,
      birthplace: c.web.birthplace,
      timeUnknown: c.timeUnknown
    });

    // ── 웹 경로: API 호출 ──
    const res = await fetch(`${BASE}/api/saju`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(c.web)
    });
    const body = await res.json();

    if (!res.ok) {
      check(c.label, false, `웹 계산 실패 (HTTP ${res.status}): ${JSON.stringify(body).slice(0, 200)}`);
      continue;
    }

    const webSummary = body.summary;

    // ── 대조 ──
    const diff = firstDiff(webSummary, cliSummary);
    check(`축약본 완전 일치`, diff === null, diff === null
      ? `${cliSummary.sajuString} · 대운 ${cliSummary.luck.current.ganji}(${cliSummary.luck.current.tenGod})`
      : `첫 차이 → ${diff}`);

    // 저장까지 됐는지 (파일이 실제로 남아야 결과 화면이 뜬다)
    const saved = await fetch(`${BASE}/api/result/${body.id}`);
    const savedBody = saved.ok ? await saved.json() : null;
    check('  저장 후 조회 가능', saved.ok && firstDiff(savedBody.summary, cliSummary) === null,
      saved.ok ? `id ${body.id}` : `HTTP ${saved.status}`);
    console.log('');
  }

  // 입력 검증도 확인 — 잘못된 입력이 조용히 통과하면 안 된다
  console.log('[입력 검증]');
  const bad = [
    { label: '연도 범위 밖', body: { calendar: 'solar', year: 1850, month: 1, day: 1, hour: 1, gender: 'M', birthplace: '서울' }, field: 'year' },
    { label: '없는 날짜 (2월 30일)', body: { calendar: 'solar', year: 1990, month: 2, day: 30, hour: 1, gender: 'M', birthplace: '서울' }, field: 'day' },
    { label: '성별 누락', body: { calendar: 'solar', year: 1990, month: 6, day: 15, hour: 1, birthplace: '서울' }, field: 'gender' },
    { label: '목록에 없는 출생지', body: { calendar: 'solar', year: 1990, month: 6, day: 15, hour: 1, gender: 'M', birthplace: '평양' }, field: 'birthplace' },
    { label: '존재하지 않는 윤달', body: { calendar: 'lunar', year: 1991, month: 5, day: 1, isLeapMonth: true, hour: 1, gender: 'M', birthplace: '서울' }, field: 'isLeapMonth' }
  ];
  for (const b of bad) {
    const res = await fetch(`${BASE}/api/saju`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b.body)
    });
    const body = await res.json().catch(() => ({}));
    const fields = (body.errors || []).map((e) => e.field);
    check(b.label, res.status === 400 && fields.includes(b.field),
      `HTTP ${res.status} · ${(body.errors || []).map((e) => `${e.field}: ${e.message}`).join(' / ').slice(0, 120)}`);
  }

  // path traversal
  console.log('\n[경로 보안]');
  for (const evil of ['..%2F..%2Fpackage', '%2Fetc%2Fpasswd', 'a%00b']) {
    const res = await fetch(`${BASE}/api/result/${evil}`);
    check(`거부: ${decodeURIComponent(evil)}`, res.status === 400 || res.status === 404, `HTTP ${res.status}`);
  }

  console.log('\n' + '='.repeat(72));
  console.log(fail === 0 ? `전체 통과 (${pass}건)` : `실패 ${fail}건 / 전체 ${pass + fail}건`);
  console.log('='.repeat(72) + '\n');
  if (fail) process.exit(1);
}

main().catch((e) => { console.error('\n오류: ' + e.message); process.exit(1); });
