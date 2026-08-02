/**
 * 대화형 사주 계산 — node saju.js
 *
 * 묻는 순서대로 답하면 전체 결과지표를 출력하고, 이어서 GPT 해석을 붙여 출력한 뒤
 * result/ · result_original/ · interpretation/ 에 같은 파일명으로 저장한다.
 *
 * [개인정보 — 중요]
 *   · 계산은 전부 이 컴퓨터 안에서 이뤄진다(엔진·절기·음력 데이터 모두 로컬).
 *   · **해석 단계에서만** 축약본이 OpenAI API 로 전송된다.
 *     이름(meta.name)은 떼고 보낸다 — 해석에 쓰이지 않으므로 뺀다(llmInterpret.js 참조).
 *     나가는 것은 생년월일시·성별·출생지와 그로부터 계산된 지표다.
 *   · 전송이 싫으면 --no-llm 을 쓰면 된다. 그러면 아무것도 밖으로 나가지 않는다.
 *
 * [옵션]
 *   --no-save          파일로 저장하지 않는다
 *   --no-llm           지표만 출력하고 GPT 해석을 건너뛴다 (= 외부 전송 없음)
 *   --model <이름>     해석에 쓸 OpenAI 모델 (기본 llmInterpret.js 의 MODEL)
 */

const path = require('path');
const readline = require('readline/promises');

const saju = require('./index.js');
const { renderReport } = require('./output/report.js');
const { toLlmSummary } = require('./output/toLlmSummary.js');
const { saveResult, saveInterpretation } = require('./output/saveResult.js');
const llm = require('./llmInterpret.js');

const NO_SAVE = process.argv.includes('--no-save');
const NO_LLM = process.argv.includes('--no-llm');
const MODEL = (() => {
  const i = process.argv.indexOf('--model');
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : llm.MODEL;
})();

// 국내 도시 경도 (출생지 → 진태양시 보정용). 위도는 쓰지 않는다 —
// 태양 남중 시각은 경도와 균시차로만 정해지므로 사주 계산에 위도가 필요 없다.
const CITY_GROUPS = [
  { region: '광역시', cities: [
    ['서울', 126.9784], ['부산', 129.0300], ['대구', 128.5911], ['인천', 126.7052],
    ['광주', 126.9156], ['대전', 127.3849], ['울산', 129.3167], ['세종', 127.2922]
  ] },
  { region: '경기', cities: [
    ['수원', 127.0089], ['고양', 126.8350], ['성남', 127.1378], ['부천', 126.7831],
    ['화성', 126.8169], ['안산', 126.8219], ['안양', 126.9269], ['의정부', 127.0474],
    ['광명', 126.8664], ['군포', 126.9469], ['구리', 127.1394], ['하남', 127.2056],
    ['오산', 127.0706], ['김포', 126.7142], ['이천', 127.4425], ['여주', 127.6339],
    ['양주', 127.0617], ['남양주', 127.2142]
  ] },
  { region: '강원', cities: [
    ['춘천', 127.7342], ['강릉', 128.8724], ['원주', 127.9453], ['속초', 128.5918],
    ['동해', 129.1069], ['철원', 127.2175]
  ] },
  { region: '충북', cities: [['청주', 127.4897], ['충주', 127.9287]] },
  { region: '충남', cities: [
    ['천안', 127.1522], ['아산', 127.0042], ['서산', 126.4522], ['공주', 127.1247],
    ['보령', 126.5977], ['부여', 126.9091], ['논산', 127.0847]
  ] },
  { region: '전북', cities: [
    ['전주', 127.1489], ['익산', 126.9544], ['군산', 126.7114], ['정읍', 126.9170]
  ] },
  { region: '전남', cities: [
    ['목포', 126.3918], ['여수', 127.6621], ['순천', 127.4878], ['광양', 127.6957],
    ['나주', 126.7175], ['해남', 126.5989]
  ] },
  { region: '경북', cities: [
    ['안동', 128.7227], ['포항', 129.3648], ['경주', 129.2117], ['구미', 128.3360],
    ['경산', 128.7378], ['영주', 128.6308], ['문경', 128.1995], ['김천', 128.1198],
    ['상주', 128.1606]
  ] },
  { region: '경남', cities: [
    ['창원', 128.6811], ['김해', 128.8811], ['진주', 128.0847], ['양산', 129.0336],
    ['거제', 128.7056], ['통영', 128.4278], ['밀양', 128.7489]
  ] },
  { region: '제주', cities: [['제주', 126.5219], ['서귀포', 126.5618]] }
];

// 번호 선택용 평탄화 목록 (표시 순서 = 번호 순서)
const CITIES = [];
CITY_GROUPS.forEach((g) => g.cities.forEach((c) => CITIES.push(c)));

// ─────────────────────────────────────────────────────────
// 입력 헬퍼 — 형식이 틀리면 이유를 알려주고 다시 묻는다
// ─────────────────────────────────────────────────────────

/**
 * rl.question() 은 자기가 호출되기 전에 도착한 줄을 흘려버려서
 * 파이프 입력(테스트·스크립트)에서 질문이 건너뛰어진다.
 * 비동기 이터레이터로 한 줄씩 당겨오면 TTY·파이프 양쪽에서 동일하게 동작한다.
 */
function makeAsk(rl) {
  const lines = rl[Symbol.asyncIterator]();

  return async function ask(question, parse, { allowEmpty = false, defaultValue } = {}) {
    for (;;) {
      process.stdout.write(question);
      const { value, done } = await lines.next();
      if (done) throw new Error('입력이 중단되었습니다.');
      if (!process.stdin.isTTY) console.log(value); // 파이프 입력일 때 무엇이 들어갔는지 보이게
      const raw = String(value).trim();
      if (!raw) {
        if (defaultValue !== undefined) return defaultValue;
        if (allowEmpty) return null;
        console.log('   → 값을 입력해 주세요.\n');
        continue;
      }
      try {
        return parse(raw);
      } catch (e) {
        console.log('   → ' + e.message + '\n');
      }
    }
  };
}

function parseChoice(raw, max) {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > max) throw new Error(`1~${max} 중에서 골라 주세요.`);
  return n;
}

function parseYesNo(raw) {
  const v = raw.toLowerCase();
  if (['y', 'yes', 'ㅇ', '예', '네'].includes(v)) return true;
  if (['n', 'no', 'ㄴ', '아니오', '아니요'].includes(v)) return false;
  throw new Error('y 또는 n 으로 답해 주세요.');
}

/** 연도 범위는 여기서 바로 걸러야 한다 — 끝까지 다 묻고 나서 거절하면 입력을 통째로 날린다 */
function makeDateParser(minYear, maxYear, label) {
  return function parseDate(raw) {
    const m = raw.replace(/[./]/g, '-').match(/^(\d{4})-?(\d{1,2})-?(\d{1,2})$/);
    if (!m) throw new Error('YYYY-MM-DD 형식으로 입력해 주세요. (예: 1990-06-15)');
    const [, y, mo, d] = m.map(Number);
    if (y < minYear || y > maxYear) {
      throw new Error(`${label} 지원 범위는 ${minYear}~${maxYear} 입니다. (입력: ${y})`);
    }
    if (mo < 1 || mo > 12) throw new Error(`월은 1~12 입니다. (입력: ${mo})`);
    if (d < 1 || d > 31) throw new Error(`일은 1~31 입니다. (입력: ${d})`);
    return { year: y, month: mo, day: d };
  };
}

function parseTime(raw) {
  if (['모름', 'ㅁ', 'x', 'X', '?', 'unknown', 'm'].includes(raw)) return null; // 시각 미상
  const m = raw.match(/^(\d{1,2})[:시]?\s*(\d{1,2})?분?$/);
  if (!m) throw new Error("HH:MM 형식으로 입력하거나, 모르면 '모름' 이라고 입력해 주세요.");
  const h = Number(m[1]), mi = Number(m[2] || 0);
  if (h > 23) throw new Error(`시는 0~23 입니다. (입력: ${h})`);
  if (mi > 59) throw new Error(`분은 0~59 입니다. (입력: ${mi})`);
  return { hour: h, minute: mi };
}

function parseGender(raw) {
  const v = raw.toLowerCase();
  if (['m', '남', '남자', '1'].includes(v)) return 'M';
  if (['f', '여', '여자', '2'].includes(v)) return 'F';
  throw new Error('남(M) 또는 여(F) 로 입력해 주세요.');
}

/** 한글은 2칸을 차지하므로 폭을 세서 맞춘다 */
function padCell(s, width) {
  let w = 0;
  for (const ch of String(s)) w += /[ᄀ-ᇿ　-鿿가-힯]/.test(ch) ? 2 : 1;
  return String(s) + ' '.repeat(Math.max(0, width - w));
}

/** 지역별로 묶어서 번호와 함께 출력 */
function printCityList() {
  let n = 0;
  for (const g of CITY_GROUPS) {
    const cells = g.cities.map((c) => {
      n++;
      return padCell(`${String(n).padStart(2)}) ${c[0]}`, 13);
    });
    const lines = [];
    for (let i = 0; i < cells.length; i += 5) lines.push(cells.slice(i, i + 5).join('').trimEnd());
    console.log(`   [${g.region}]`);
    lines.forEach((l) => console.log('     ' + l));
  }
}

/** '수원시', '수원 시', '고양특별시' 같은 입력을 비교용으로 정규화 */
function normalizeCityInput(raw) {
  return String(raw).replace(/\s+/g, '').replace(/(특별자치|광역|특별)?(시|도|군|구)$/, '');
}

/**
 * 출생지 해석 — 번호 / 도시명 / 경도 를 모두 받는다.
 * 이름은 정확히 안 써도 되게 단계적으로 매칭하고, 후보가 여럿이면 되묻는다.
 *   번호(1~69) → 목록 순서 / 124~132 실수 → 경도 직접 입력
 */
function parseCity(raw) {
  const q = String(raw).trim();

  // 번호 — 목록 범위(1~69)와 경도 범위(124~132)는 겹치지 않는다
  if (/^\d+$/.test(q)) {
    const n = Number(q);
    if (n >= 1 && n <= CITIES.length) return { name: CITIES[n - 1][0], longitude: CITIES[n - 1][1] };
    if (n < 124 || n > 132) {
      throw new Error(
        `${n} 은 목록 번호(1~${CITIES.length})도 국내 경도(124~132)도 아닙니다.`
      );
    }
  }

  // 경도 직접 입력
  const lon = Number(q);
  if (Number.isFinite(lon) && q !== '') {
    if (lon >= 124 && lon <= 132) {
      return { name: `경도 ${lon}°`, longitude: lon, custom: true };
    }
    throw new Error(`경도는 국내 범위(124~132) 안이어야 합니다. (입력: ${lon})`);
  }

  // 이름 매칭
  // 접미사를 떼기 전 형태로 먼저 맞춰본다 — '대구'는 끝의 '구'가 행정구역이 아니다.
  const nospace = q.replace(/\s+/g, '');
  const stripped = normalizeCityInput(q);
  if (!nospace) throw new Error('출생지를 입력해 주세요.');

  for (const cand of (stripped && stripped !== nospace) ? [nospace, stripped] : [nospace]) {
    const hit = CITIES.find((c) => c[0] === cand);
    if (hit) return { name: hit[0], longitude: hit[1] };
  }

  // 정확 일치가 없으면 접미사 뗀 쪽으로 앞부분 → 역방향 → 부분 포함 순으로 좁힌다
  const nq = stripped || nospace;
  const tiers = [
    CITIES.filter((c) => c[0].startsWith(nq)),
    CITIES.filter((c) => nq.startsWith(c[0])),
    CITIES.filter((c) => c[0].includes(nq))
  ];

  for (const hits of tiers) {
    if (hits.length === 1) return { name: hits[0][0], longitude: hits[0][1] };
    if (hits.length > 1) {
      throw new Error(
        `'${q}' 에 해당하는 곳이 여러 곳입니다: ${hits.map((c) => c[0]).join(', ')}\n` +
        '     → 도시 이름을 정확히 쓰거나 번호로 골라 주세요.'
      );
    }
  }

  throw new Error(
    `'${q}' 를 목록에서 찾지 못했습니다.\n` +
    `     → 1~${CITIES.length} 번호, 도시 이름, 또는 경도(124~132)를 입력해 주세요.`
  );
}


/** 토큰 사용량 한 줄 — 비용이 얼마나 드는 기능인지 매번 눈에 보이게 한다 */
function formatUsage(res) {
  const u = res.usage || {};
  const parts = [`${res.model} · ${(res.elapsedMs / 1000).toFixed(1)}초`];
  if (u.prompt_tokens) parts.push(`입력 ${u.prompt_tokens} 토큰`);
  if (u.completion_tokens) parts.push(`출력 ${u.completion_tokens} 토큰`);
  const reasoning = u.completion_tokens_details && u.completion_tokens_details.reasoning_tokens;
  if (reasoning) parts.push(`추론 ${reasoning} 토큰`);
  if (res.attempts > 1) parts.push(`${res.attempts}회 시도`);
  if (res.finishReason && res.finishReason !== 'stop') parts.push(`종료 사유 ${res.finishReason}`);
  return parts.join(' · ');
}

// ─────────────────────────────────────────────────────────
// 메인
// ─────────────────────────────────────────────────────────

async function main() {
  const meta = await saju.init();

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: !!process.stdin.isTTY
  });
  const ask = makeAsk(rl);

  console.log('');
  console.log('═'.repeat(74));
  console.log('  사주 계산 — 정보를 입력해 주세요');
  console.log('═'.repeat(74));
  console.log(`  절기 데이터 ${meta.solarTerms.minYear}~${meta.solarTerms.maxYear} · ` +
    `음력 데이터 ${meta.lunar.minYear}~${meta.lunar.maxYear}`);
  // 사실대로 알린다 — 계산은 로컬, 해석은 외부 API. 어디까지 나가는지 숨기지 않는다.
  if (NO_LLM) {
    console.log('  계산은 이 컴퓨터 안에서만 이뤄집니다. (--no-llm — 외부 전송 없음)');
  } else {
    console.log(`  계산은 이 컴퓨터에서 하고, 해석은 OpenAI(${MODEL}) 로 보냅니다.`);
    console.log('  전송되는 것: 생년월일시·성별·출생지와 계산된 지표. 이름은 보내지 않습니다.');
    console.log('  전송을 원치 않으면 --no-llm 으로 실행하세요.');
  }
  console.log('─'.repeat(74) + '\n');

  try {
    // 1. 이름
    const name = await ask('1. 이름 (결과 파일명에 쓰입니다) : ', (v) => v);

    // 2. 달력
    const calChoice = await ask('\n2. 양력 / 음력\n   1) 양력   2) 음력\n   선택 : ', (v) => parseChoice(v, 2));
    const calendar = calChoice === 1 ? 'solar' : 'lunar';

    // 3. 생년월일
    const isLunar = calendar === 'lunar';
    const minYear = isLunar ? meta.lunar.minYear : meta.solarTerms.minYear;
    const maxYear = isLunar ? meta.lunar.maxYear : meta.solarTerms.maxYear;
    const label = isLunar ? '음력' : '양력';
    const date = await ask(
      `\n3. 생년월일 (${label}, ${minYear}~${maxYear})\n   예: 1990-06-15\n   입력 : `,
      makeDateParser(minYear, maxYear, label));

    // 3-b. 윤달
    let isLeapMonth = false;
    if (calendar === 'lunar') {
      isLeapMonth = await ask('   윤달입니까? (y/n) [기본 n] : ', parseYesNo, { defaultValue: false });
    }

    // 4. 출생 시각
    const time = await ask("\n4. 출생 시각 (24시간제)\n   예: 14:30   /   모르면 '모름'\n   입력 : ", parseTime, { allowEmpty: false });
    const timeUnknown = time === null;
    if (timeUnknown) {
      console.log('   → 시각 미상으로 처리합니다. 시주는 참고용으로만 보세요.');
    }

    // 5. 성별
    const gender = await ask('\n5. 성별 (대운 방향을 정합니다)\n   남(M) / 여(F) : ', parseGender);

    // 6. 출생지
    console.log('\n6. 출생지 (진태양시 보정에 씁니다)');
    printCityList();
    const city = await ask(`   번호(1~${CITIES.length}) / 도시명 / 경도 [기본 1 서울] : `, parseCity,
      { defaultValue: { name: '서울', longitude: 126.9784 } });

    // 7. 야자시
    const zi = await ask('\n7. 야자시(23시 이후를 다음 날로) 적용? (y/n) [기본 n] : ',
      parseYesNo, { defaultValue: false });

    rl.close();

    // ── 계산 ──
    const input = {
      calendar,
      year: date.year, month: date.month, day: date.day,
      isLeapMonth,
      hour: timeUnknown ? 12 : time.hour,
      minute: timeUnknown ? 0 : time.minute,
      gender,
      longitude: city.longitude,
      dayBoundary: zi ? 'zi' : 'midnight'
    };

    const result = saju.calculateSaju(input);
    if (result.error) {
      console.error('\n계산할 수 없습니다: ' + result.error);
      process.exit(1);
    }

    // 결과지표 출력. 축약본은 여기서 한 번만 만들어 저장·해석이 같은 객체를 쓴다.
    renderReport(result, { timeUnknown, name });
    const summary = toLlmSummary(result, { name, birthplace: city.name, timeUnknown });

    // ── 저장 ──
    const rel = (p) => path.relative(__dirname, p).replace(/\\/g, '/');
    let saved = null;
    if (NO_SAVE) {
      console.log('\n  (--no-save 지정 — 파일로 저장하지 않았습니다)');
    } else {
      saved = saveResult(name, input, result, timeUnknown, city.name, summary);
      console.log('\n  저장 완료');
      console.log(`    원본(감사용)   : ${rel(saved.originalPath)}`);
      console.log(`    축약본(LLM용)  : ${rel(saved.summaryPath)}`);
    }

    // ── 해석 (GPT API) ──
    // 실패해도 위 지표·저장은 그대로 유효하므로 예외로 흐름을 끊지 않는다.
    if (NO_LLM) {
      console.log('\n  (--no-llm 지정 — 해석을 건너뜁니다. `node interpret.js` 로 나중에 붙일 수 있습니다)');
    } else {
      const line = '═'.repeat(74);
      console.log('\n' + line);
      console.log(`  해석 (${MODEL})`);
      console.log(line);

      // 진행 표시는 터미널에서만 \r 로 지운다. 파이프·리다이렉트에서는 \r 가
      // 지워지지 않고 다음 줄과 겹쳐 찍히므로 그냥 한 줄로 낸다.
      const tty = !!process.stdout.isTTY;
      const WAIT = '  해석을 생성하는 중입니다…';
      if (tty) process.stdout.write(WAIT + '\r');
      else console.log(WAIT);
      const clearWait = () => { if (tty) process.stdout.write('\r' + ' '.repeat(WAIT.length + 2) + '\r'); };

      try {
        const res = await llm.requestInterpretation(summary, { model: MODEL });
        clearWait();
        console.log(res.text + '\n');
        console.log('─'.repeat(74));
        console.log('  ' + formatUsage(res));
        if (saved) {
          const file = saveInterpretation(saved.base, res.text, { model: res.model });
          console.log(`  해석 저장      : ${rel(file)}`);
        }
      } catch (err) {
        clearWait();
        console.log('  해석을 생성하지 못했습니다.');
        console.log('  ' + String(err.message).split('\n').join('\n  '));
        console.log('\n  (계산 결과와 저장 파일은 정상입니다. 아래 명령으로 해석만 다시 돌릴 수 있습니다)');
        console.log('    node interpret.js');
      }
    }
    console.log('');
  } catch (e) {
    rl.close();
    throw e;
  }
}

main().catch((e) => {
  console.error('\n오류: ' + e.message);
  process.exit(1);
});
