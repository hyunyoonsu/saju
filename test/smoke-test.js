/**
 * 스모크 테스트 — 데이터 주입 배선이 실제로 동작하는지 확인한다.
 *   실행: node smoke-test.js
 *
 * 검증 대상:
 *   1) 양력 입력
 *   2) 음력 입력
 *   3) 음력 윤달 입력 (2033년 윤11월 — 실존 여부까지 데이터에서 직접 확인)
 *   4) 초기화 가드 / 중복 로드 방지 / 범위 밖 음력 연도 에러 메시지
 */

const saju = require('../index.js');
const sajuInit = require('../core/sajuInit.js');

let failures = 0;

function check(label, ok, detail) {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? ' — ' + detail : ''}`);
  if (!ok) failures++;
}

function report(title, input) {
  console.log(`\n[${title}]`);
  console.log('  input:', JSON.stringify(input));

  const r = saju.calculateSaju(input);
  if (r.error) {
    console.log('  error:', r.error);
    check(title, false, r.error);
    return r;
  }

  console.log('  sajuString         :', r.sajuString);
  console.log('  solarTerm.sajuYear :', r.solarTerm.sajuYear);
  console.log('  solarTerm.currentTerm:', r.solarTerm.currentTerm, '/ next:', r.solarTerm.nextTerm);
  console.log('  변환된 양력        :', `${r.birthInfo.solar.year}-${r.birthInfo.solar.month}-${r.birthInfo.solar.day}`);
  console.log('  일간 / 대운        :', r.pillars.day.stemName, '/', r.luck.direction, r.luck.startAge + '세 시작');

  check(title, !!r.sajuString && Number.isFinite(r.solarTerm.sajuYear));
  return r;
}

async function main() {
  console.log('='.repeat(70));
  console.log('사주 엔진 데이터 초기화 스모크 테스트');
  console.log('='.repeat(70));

  // ── 0. 초기화 전 호출은 막혀야 한다 ──────────────────────────
  console.log('\n[0] 초기화 가드');
  try {
    saju.calculateSaju({ year: 1990, month: 6, day: 15 });
    check('초기화 전 calculateSaju 는 throw 해야 함', false, 'throw 하지 않음');
  } catch (e) {
    check('초기화 전 calculateSaju 차단', /초기화되지 않았습니다/.test(e.message), e.message);
  }

  // ── 1. 초기화 (중복 호출해도 read 는 한 번) ──────────────────
  const meta1 = await saju.init();
  const meta2 = await saju.init();
  check('중복 init() 캐싱 (동일 meta 인스턴스)', meta1 === meta2);
  check('절기 데이터 범위 1900~2100', meta1.solarTerms.minYear === 1900 && meta1.solarTerms.maxYear === 2100,
    `${meta1.solarTerms.minYear}~${meta1.solarTerms.maxYear}`);
  check('음력 데이터 범위 1900~2050', meta1.lunar.minYear === 1900 && meta1.lunar.maxYear === 2050,
    `${meta1.lunar.minYear}~${meta1.lunar.maxYear} (마지막 해는 ${meta1.lunar.lastAvailableMonth}월까지)`);

  // ── 2. 2033년 윤11월이 실제로 존재하는 윤달인지 데이터에서 확인 ──
  console.log('\n[윤달 실존 확인] 2033년 윤11월');
  const lunar2033 = sajuInit.getMeta() && require('../data/LUNAR_1900_2050.json')['2033'];
  const leapRec = lunar2033.find((m) => Number(m.month) === 11 && m.leap === true);
  const leapMonths = lunar2033.filter((m) => m.leap).map((m) => `윤${m.month}월(${m.start}, ${m.days}일)`);
  console.log('  2033년 윤달 목록:', leapMonths.length ? leapMonths.join(', ') : '없음');
  check('2033년 윤11월 실존', !!leapRec, leapRec ? `초하루 ${leapRec.start}, ${leapRec.days}일` : '데이터에 없음');

  // ── 3. 3가지 케이스 ────────────────────────────────────────
  report('케이스 1 · 양력 1990-06-15 12:00 서울', {
    calendar: 'solar',
    year: 1990, month: 6, day: 15, hour: 12, minute: 0,
    gender: 'M', longitude: 126.9784
  });

  report('케이스 2 · 음력 1990-05-03 12:00 서울', {
    calendar: 'lunar',
    year: 1990, month: 5, day: 3, hour: 12, minute: 0,
    gender: 'M', longitude: 126.9784
  });

  report('케이스 3 · 음력 2033년 윤11월 1일 12:00 서울', {
    calendar: 'lunar',
    year: 2033, month: 11, day: 1, isLeapMonth: true,
    hour: 12, minute: 0,
    gender: 'M', longitude: 126.9784
  });

  // ── 4. 범위 밖 음력 연도 메시지 ─────────────────────────────
  console.log('\n[범위 밖 음력 연도]');
  const over = saju.calculateSaju({ calendar: 'lunar', year: 2051, month: 3, day: 5, hour: 12 });
  console.log('  2051년 음력 →', over.error);
  check('2051년 음력 에러 메시지', over.error === '지원 범위를 벗어난 음력 연도입니다 (1900~2050)', over.error);

  const overMonth = saju.calculateSaju({ calendar: 'lunar', year: 2050, month: 12, day: 1, hour: 12 });
  console.log('  2050년 음력 12월 →', overMonth.error);
  check('2050년 12월(데이터 없음) 에러 메시지', /지원 범위를 벗어난 음력 날짜입니다/.test(overMonth.error || ''), overMonth.error);

  // 대조군: 윤달이 아닌데 윤달로 요청한 경우 — 엔진 메시지를 그대로 살린다
  // (1991년에는 윤달이 아예 없다. 참고로 1990년에는 윤5월이 실제로 존재한다.)
  const noLeap = saju.calculateSaju({ calendar: 'lunar', year: 1991, month: 5, day: 1, isLeapMonth: true, hour: 12 });
  console.log('  1991년 윤5월(없음) →', noLeap.error);
  check('존재하지 않는 윤달 메시지 유지', /존재하지 않습니다/.test(noLeap.error || ''), noLeap.error);

  console.log('\n' + '='.repeat(70));
  console.log(failures === 0 ? '전체 통과' : `실패 ${failures}건`);
  console.log('='.repeat(70));
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('\n스모크 테스트 중단:', err.message);
  process.exit(1);
});
