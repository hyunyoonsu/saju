/**
 * 사주 계산 엔진 (Saju Calculation Engine)
 * 생년월일시를 사주팔자로 변환하는 만세력 계산
 *
 * [설계 원칙]
 * 이 엔진은 "규칙으로 확정되는 데이터"만 계산한다.
 *   - 팔자(여덟 글자), 지장간, 십신(천간+지지), 오행 분포, 대운
 * 신강/신약·용신·성격/직업 등 "관점이 개입하는 해석"은 계산하지 않는다.
 *   → 이 엔진의 출력을 근거 데이터로 삼아 LLM 등 상위 계층에서 해석한다.
 *
 * [외부 데이터 2종 — 주입 필요]
 *   1) 절기: solar_terms_1900_2100.json  → setSolarTermsData() / loadSolarTermsData()
 *   2) 음력: lunar_calendar_1900_2100.json → setLunarData() / loadLunarData()
 *      (음력 입력을 쓰지 않으면 2)는 생략 가능)
 *
 * [시각 처리 — 중요]
 * 두 종류의 시각을 구분해서 쓴다.
 *   · 절대시각(UTC instant) : 연주/월주 판정용.
 *     절입(節入)은 태양이 특정 황경에 도달하는 "물리적 순간"이므로,
 *     출생의 절대시각과 절입의 절대시각을 그대로 비교하는 것이 정확하다.
 *     (진태양시 보정은 같은 순간을 다른 시계로 읽는 것뿐이라 비교 결과를 바꾸면 안 된다)
 *   · 진태양시(true local solar time) : 일주/시주 판정용.
 *     시진(時辰)은 그 지역 태양의 남중을 기준으로 나뉘므로 출생지 경도·균시차 보정이 필요하다.
 */

// ─────────────────────────────────────────────────────────────
// 기본 상수
// ─────────────────────────────────────────────────────────────

// 천간(天干) 10개
const HEAVENLY_STEMS = ['갑', '을', '병', '정', '무', '기', '경', '신', '임', '계'];
const HEAVENLY_STEMS_CHI = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
const HEAVENLY_ELEMENTS = ['목', '목', '화', '화', '토', '토', '금', '금', '수', '수'];
const HEAVENLY_YIN_YANG = ['양', '음', '양', '음', '양', '음', '양', '음', '양', '음'];

// 지지(地支) 12개
const EARTHLY_BRANCHES = ['자', '축', '인', '묘', '진', '사', '오', '미', '신', '유', '술', '해'];
const EARTHLY_BRANCHES_CHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
const EARTHLY_ELEMENTS = ['수', '토', '목', '목', '토', '화', '화', '토', '금', '금', '토', '수'];
const EARTHLY_YIN_YANG = ['양', '음', '양', '음', '양', '음', '양', '음', '양', '음', '양', '음'];
const EARTHLY_ANIMALS = ['쥐', '소', '범', '토끼', '용', '뱀', '말', '양', '원숭이', '닭', '개', '돼지'];

// 십신(十神) 이름 (index = 관계코드)
const TEN_GOD_NAMES = ['비견', '겁재', '식신', '상관', '편재', '정재', '편관', '정관', '편인', '정인'];

/**
 * 지장간(支藏干) 표준표 — 여기(餘氣)·중기(中氣)·정기(正氣) 순, 값은 천간 index.
 * 배열의 마지막 원소가 정기(正氣, 그 지지의 대표 기운)이다.
 */
const HIDDEN_STEMS = {
  0:  [8, 9],        // 子: 壬 癸
  1:  [9, 7, 5],     // 丑: 癸 辛 己
  2:  [4, 2, 0],     // 寅: 戊 丙 甲
  3:  [0, 1],        // 卯: 甲 乙
  4:  [1, 9, 4],     // 辰: 乙 癸 戊
  5:  [4, 6, 2],     // 巳: 戊 庚 丙
  6:  [2, 5, 3],     // 午: 丙 己 丁
  7:  [3, 1, 5],     // 未: 丁 乙 己
  8:  [4, 8, 6],     // 申: 戊 壬 庚
  9:  [6, 7],        // 酉: 庚 辛
  10: [7, 3, 4],     // 戌: 辛 丁 戊
  11: [4, 0, 8]      // 亥: 戊 甲 壬
};

/** 월 경계로 쓰이는 12절(節) → 월지(monthOrder). 지지 index = monthOrder % 12 */
const MONTH_TERMS = {
  '입춘': 2,  '경칩': 3,  '청명': 4,  '입하': 5,
  '망종': 6,  '소서': 7,  '입추': 8,  '백로': 9,
  '한로': 10, '입동': 11, '대설': 12, '소한': 1
};

const MS_PER_MIN = 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const SEOUL_LONGITUDE = 126.9784; // 서울 시청 기준 기본값

// ─────────────────────────────────────────────────────────────
// 한국 표준시 이력 / 서머타임 (검증된 실제 시행 기록)
// ─────────────────────────────────────────────────────────────

/**
 * 대한민국 표준시 기준자오선 변경 이력.
 * offsetMin = UTC 대비 분. 경계값은 해당 지역 벽시계(local wall clock) 기준으로 비교한다.
 *   1908-04-01 ~ 1911-12-31 : UTC+8:30 (동경 127.5°)
 *   1912-01-01 ~ 1954-03-20 : UTC+9:00 (동경 135°)
 *   1954-03-21 ~ 1961-08-09 : UTC+8:30 (동경 127.5°)
 *   1961-08-10 ~ 현재        : UTC+9:00 (동경 135°)
 * ※ 1908-04-01 이전에는 법정 표준시가 없었으므로 출생지 지방평균시(LMT)로 처리한다.
 */
const STANDARD_TIME_HISTORY = [
  { from: '1908-04-01T00:00', offsetMin: 510, meridian: 127.5 },
  { from: '1912-01-01T00:00', offsetMin: 540, meridian: 135 },
  { from: '1954-03-21T00:00', offsetMin: 510, meridian: 127.5 },
  { from: '1961-08-10T00:00', offsetMin: 540, meridian: 135 }
];

/**
 * 대한민국 일광절약시간제(서머타임) 시행 구간. 구간 안이면 시계가 1시간 앞당겨져 있었다.
 * 경계 시각은 시행 당시의 벽시계 기준.
 */
const DST_PERIODS = [
  ['1948-06-01T00:00', '1948-09-13T00:00'],
  ['1949-04-03T00:00', '1949-09-11T00:00'],
  ['1950-04-01T00:00', '1950-09-10T00:00'],
  ['1951-05-06T00:00', '1951-09-09T00:00'],
  ['1955-05-05T00:00', '1955-09-09T00:00'],
  ['1956-05-20T00:00', '1956-09-30T00:00'],
  ['1957-05-05T00:00', '1957-09-22T00:00'],
  ['1958-05-04T00:00', '1958-09-21T00:00'],
  ['1959-05-03T00:00', '1959-09-20T00:00'],
  ['1960-05-01T00:00', '1960-09-18T00:00'],
  ['1987-05-10T02:00', '1987-10-11T03:00'],
  ['1988-05-08T02:00', '1988-10-09T03:00']
];

// ─────────────────────────────────────────────────────────────
// 외부 데이터 주입 (절기 / 음력)
// ─────────────────────────────────────────────────────────────

let SOLAR_TERMS_DATA = null;
let LUNAR_DATA = null;

/** 절기 데이터 주입. 구조: data["1900"]["입춘"] = { longitude, utc, kst } */
function setSolarTermsData(data) { SOLAR_TERMS_DATA = data; return SOLAR_TERMS_DATA; }

async function loadSolarTermsData(url = 'solar_terms_1900_2100.json') {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`절기 데이터 로드 실패: ${url} (${res.status})`);
  SOLAR_TERMS_DATA = await res.json();
  return SOLAR_TERMS_DATA;
}

/**
 * 음력 데이터 주입.
 * 기대 구조 — 음력 연도별 "월 목록":
 *   data["1900"] = [
 *     { month: 1, leap: false, start: "1900-01-31", days: 29 },
 *     { month: 2, leap: false, start: "1900-03-01", days: 30 },
 *     { month: 8, leap: true,  start: "1900-09-24", days: 29 },   // 윤8월
 *     ...
 *   ]
 *   start = 그 음력 달 초하루의 '양력' 날짜(YYYY-MM-DD), days = 그 달의 일수(29 또는 30)
 */
function setLunarData(data) { LUNAR_DATA = data; return LUNAR_DATA; }

async function loadLunarData(url = 'lunar_calendar_1900_2100.json') {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`음력 데이터 로드 실패: ${url} (${res.status})`);
  LUNAR_DATA = await res.json();
  return LUNAR_DATA;
}

/**
 * 음력 → 양력 변환
 * @param {number} ly 음력 연도, @param {number} lm 음력 월, @param {number} ld 음력 일
 * @param {boolean} isLeap 윤달 여부
 * @returns {{year:number, month:number, day:number}}
 */
function lunarToSolar(ly, lm, ld, isLeap = false) {
  if (!LUNAR_DATA) {
    throw new Error('음력 데이터가 로드되지 않았습니다. setLunarData() 또는 loadLunarData() 를 먼저 호출하세요.');
  }
  const months = LUNAR_DATA[String(ly)];
  if (!months) throw new Error(`${ly}년 음력 데이터가 없습니다.`);

  const rec = months.find((m) => Number(m.month) === Number(lm) && Boolean(m.leap) === Boolean(isLeap));
  if (!rec) {
    throw new Error(`${ly}년 ${isLeap ? '윤' : ''}${lm}월이 존재하지 않습니다.`);
  }
  const maxDay = Number(rec.days);
  if (ld < 1 || ld > maxDay) {
    throw new Error(`${ly}년 ${isLeap ? '윤' : ''}${lm}월은 ${maxDay}일까지입니다. (입력: ${ld}일)`);
  }

  const [sy, sm, sd] = String(rec.start).split('-').map(Number);
  const t = Date.UTC(sy, sm - 1, sd) + (ld - 1) * MS_PER_DAY;
  const dt = new Date(t);
  return { year: dt.getUTCFullYear(), month: dt.getUTCMonth() + 1, day: dt.getUTCDate() };
}

// ─────────────────────────────────────────────────────────────
// 시각 보정 유틸
// ─────────────────────────────────────────────────────────────

const pad2 = (n) => String(n).padStart(2, '0');

/** 벽시계 값을 비교용 문자열로 (YYYY-MM-DDTHH:MM) */
function wallKey(y, mo, d, h, mi) {
  return `${y}-${pad2(mo)}-${pad2(d)}T${pad2(h)}:${pad2(mi)}`;
}

/** 그 시점의 법정 표준시 오프셋(분). 표준시 제정 이전이면 null */
function standardOffsetAt(key) {
  let found = null;
  for (const rec of STANDARD_TIME_HISTORY) {
    if (key >= rec.from) found = rec;
  }
  return found ? found.offsetMin : null;
}

/** 서머타임 시행 중이었는지 */
function isDstAt(key) {
  return DST_PERIODS.some(([start, end]) => key >= start && key < end);
}

/**
 * 균시차(Equation of Time, 분) — 진태양시 − 평균태양시.
 * NOAA 근사식 (정확도 약 ±0.5분).
 */
function equationOfTimeMinutes(utcDate, longitude) {
  const startOfYear = Date.UTC(utcDate.getUTCFullYear(), 0, 1);
  const dayOfYear = Math.floor((utcDate.getTime() - startOfYear) / MS_PER_DAY) + 1;
  const approxLocalHour = utcDate.getUTCHours() + longitude / 15;
  const gamma = (2 * Math.PI / 365) * (dayOfYear - 1 + (approxLocalHour - 12) / 24);
  return 229.18 * (
    0.000075
    + 0.001868 * Math.cos(gamma)
    - 0.032077 * Math.sin(gamma)
    - 0.014615 * Math.cos(2 * gamma)
    - 0.040849 * Math.sin(2 * gamma)
  );
}

/**
 * 출생 벽시계 입력을 (1) 절대시각 UTC 와 (2) 진태양시 로 변환한다.
 * @returns {{utcInstant:Date, trueSolar:{year,month,day,hour,minute}, meta:object}}
 */
function resolveBirthTime(year, month, day, hour, minute, opts) {
  const {
    longitude = SEOUL_LONGITUDE,
    useTrueSolarTime = true,
    useEquationOfTime = true,
    applyDst = true
  } = opts || {};

  const key = wallKey(year, month, day, hour, minute);

  // 1) 서머타임 되돌리기 — 입력 벽시계가 1시간 앞당겨진 상태였다면 표준시로 복원
  const dstActive = applyDst && isDstAt(key);
  const dstMin = dstActive ? 60 : 0;

  // 2) 그 시점의 법정 표준시 오프셋 (없으면 출생지 지방평균시)
  let offsetMin = standardOffsetAt(key);
  const preStandard = offsetMin === null;
  if (preStandard) offsetMin = Math.round(longitude * 4); // 1908-04-01 이전

  // 3) 절대시각(UTC) = 벽시계 − 서머타임 − 표준시오프셋
  const naiveUtcMs = Date.UTC(year, month - 1, day, hour, minute);
  const utcInstant = new Date(naiveUtcMs - (dstMin + offsetMin) * MS_PER_MIN);

  // 4) 진태양시 = UTC + 경도보정(경도×4분) + 균시차
  let trueSolarMs = utcInstant.getTime();
  let lonCorrMin = 0;
  let eotMin = 0;
  if (useTrueSolarTime) {
    lonCorrMin = longitude * 4;
    if (useEquationOfTime) eotMin = equationOfTimeMinutes(utcInstant, longitude);
    trueSolarMs += (lonCorrMin + eotMin) * MS_PER_MIN;
  } else {
    // 보정을 끄면 그 시점의 법정 표준시 벽시계를 그대로 사용
    trueSolarMs += offsetMin * MS_PER_MIN;
  }
  const ts = new Date(trueSolarMs);

  return {
    utcInstant,
    trueSolar: {
      year: ts.getUTCFullYear(),
      month: ts.getUTCMonth() + 1,
      day: ts.getUTCDate(),
      hour: ts.getUTCHours(),
      minute: ts.getUTCMinutes()
    },
    meta: {
      dstApplied: dstActive,
      standardOffsetMin: offsetMin,
      preStandardTime: preStandard,
      longitude,
      longitudeCorrectionMin: useTrueSolarTime ? Math.round(lonCorrMin * 100) / 100 : 0,
      equationOfTimeMin: useTrueSolarTime && useEquationOfTime ? Math.round(eotMin * 100) / 100 : 0,
      totalShiftMin: Math.round(((trueSolarMs - naiveUtcMs) / MS_PER_MIN) * 100) / 100
    }
  };
}

// ─────────────────────────────────────────────────────────────
// 십신 / 지장간
// ─────────────────────────────────────────────────────────────

/**
 * 십신(十神) 판정 — 일간에 대한 대상 천간의 관계.
 * 오행 상생상극 + 음양 동이(同異)로 계산 (음 일간에서도 정확).
 */
function tenGodOf(dayMaster, targetStem) {
  const dE = Math.floor(dayMaster / 2), dY = dayMaster % 2;
  const tE = Math.floor(targetStem / 2), tY = targetStem % 2;
  const k = (((tE - dE) % 5) + 5) % 5;   // 0비겁 1식상 2재성 3관성 4인성
  const idx = k * 2 + (dY === tY ? 0 : 1); // 음양 같으면 편(偏), 다르면 정(正)
  return { index: idx, name: TEN_GOD_NAMES[idx] };
}

/** 지지의 지장간 목록 (여기/중기/정기 + 각 지장간의 십신) */
function getHiddenStems(branchIndex, dayMaster) {
  const arr = HIDDEN_STEMS[branchIndex];
  const roles = arr.length === 3 ? ['여기', '중기', '정기'] : ['여기', '정기'];
  return arr.map((stem, i) => ({
    stem,
    role: roles[i],
    stemName: HEAVENLY_STEMS[stem],
    chinese: HEAVENLY_STEMS_CHI[stem],
    element: HEAVENLY_ELEMENTS[stem],
    yinYang: HEAVENLY_YIN_YANG[stem],
    tenGod: dayMaster != null ? tenGodOf(dayMaster, stem).name : null
  }));
}

// ─────────────────────────────────────────────────────────────
// 메인
// ─────────────────────────────────────────────────────────────

/**
 * 생년월일시를 사주팔자로 변환
 * @param {object} input
 * @param {'solar'|'lunar'} input.calendar   양력/음력 (기본 'solar')
 * @param {number} input.year   연도 (음력이면 음력 연도)
 * @param {number} input.month  월 (음력이면 음력 월)
 * @param {number} input.day    일 (음력이면 음력 일)
 * @param {boolean} input.isLeapMonth  음력 윤달 여부
 * @param {number} input.hour   시 (0~23), 미상이면 생략 → 12
 * @param {number} input.minute 분 (0~59)
 * @param {'M'|'F'} input.gender
 * @param {number} input.longitude  출생지 경도 (기본 서울 126.9784)
 * @param {boolean} input.useTrueSolarTime  진태양시 보정 (기본 true)
 * @param {boolean} input.useEquationOfTime 균시차 반영 (기본 true)
 * @param {'midnight'|'zi'} input.dayBoundary  일주 전환 기준 — 조자시(자정)/야자시(23시)
 */
function calculateSaju(input = {}) {
  try {
    if (!SOLAR_TERMS_DATA) {
      throw new Error('절기 데이터가 로드되지 않았습니다. setSolarTermsData() 또는 loadSolarTermsData() 를 먼저 호출하세요.');
    }

    const {
      calendar = 'solar',
      isLeapMonth = false,
      longitude = SEOUL_LONGITUDE,
      useTrueSolarTime = true,
      useEquationOfTime = true,
      dayBoundary = 'midnight'
    } = input;

    // 0. 입력 정규화
    let year = Number(input.year);
    let month = Number(input.month);
    let day = Number(input.day);
    let hour = Number(input.hour);
    let minute = Number(input.minute);
    const gender = input.gender === 'F' ? 'F' : 'M';

    if (!Number.isFinite(hour)) hour = 12;    // 출생시 미상 → 오시(午時)
    if (!Number.isFinite(minute)) minute = 0;
    hour = ((hour % 24) + 24) % 24;
    minute = ((minute % 60) + 60) % 60;

    if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
      throw new Error(`생년월일이 올바르지 않습니다: ${input.year}-${input.month}-${input.day}`);
    }

    // 1. 음력이면 양력으로 변환
    const lunarInput = calendar === 'lunar'
      ? { year, month, day, isLeapMonth }
      : null;
    if (calendar === 'lunar') {
      const conv = lunarToSolar(year, month, day, isLeapMonth);
      year = conv.year; month = conv.month; day = conv.day;
    }

    if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
      throw new Error(`지원 범위(양력 1900~2100)를 벗어났습니다: ${year}-${month}-${day}`);
    }

    // 2. 시각 보정 — 절대시각(UTC) + 진태양시
    const t = resolveBirthTime(year, month, day, hour, minute, {
      longitude, useTrueSolarTime, useEquationOfTime
    });
    const birthInstant = t.utcInstant;   // 연/월주(절입 비교)용
    const ts = t.trueSolar;              // 일/시주용

    // 3. 절기 기준 연/월 (절대시각 비교)
    const solar = toSolarTermDate(birthInstant, ts.year);

    // 4. 네 기둥
    const yearPillar = calculateYearPillar(solar.year);
    const monthPillar = calculateMonthPillar(yearPillar.stem, solar.monthOrder);
    const dayPillar = calculateDayPillar(ts.year, ts.month, ts.day, ts.hour, dayBoundary);
    const timePillar = calculateTimePillar(dayPillar.stem, ts.hour);

    const dayMaster = dayPillar.stem;

    // 5. 각 기둥에 지장간 + 십신 부착
    const pillars = { year: yearPillar, month: monthPillar, day: dayPillar, time: timePillar };
    Object.entries(pillars).forEach(([key, p]) => {
      p.stemTenGod = (key === 'day') ? '일간' : tenGodOf(dayMaster, p.stem).name;
      p.hiddenStems = getHiddenStems(p.branch, dayMaster);
      p.branchTenGod = p.hiddenStems[p.hiddenStems.length - 1].tenGod; // 정기 기준
    });

    // 6. 집계
    const tenGods = aggregateTenGods(pillars, dayMaster);
    const fiveElements = calculateFiveElements([yearPillar, monthPillar, dayPillar, timePillar]);

    // 7. 대운
    const luck = calculateLuck(monthPillar, yearPillar.stem, year, gender, birthInstant, solar);

    return {
      pillars,
      tenGods,
      fiveElements,
      luck,
      dayMaster,
      sajuString: `${yearPillar.chinese} ${monthPillar.chinese} ${dayPillar.chinese} ${timePillar.chinese}`,
      birthInfo: {
        calendar,
        lunar: lunarInput,                                   // 음력 입력 원본 (양력 입력이면 null)
        solar: { year, month, day, hour, minute },           // 변환된 양력 + 입력 시각
        gender,
        trueSolarTime: ts,                                   // 보정된 진태양시
        correction: t.meta,                                  // 보정 내역(서머타임/표준시/경도/균시차)
        utcInstant: birthInstant.toISOString(),
        dayBoundary
      },
      solarTerm: {
        sajuYear: solar.year,
        monthOrder: solar.monthOrder,
        currentTerm: solar.currentTerm,
        currentTermKst: solar.currentTermDate ? solar.currentTermDate.toISOString() : null,
        nextTerm: solar.nextTerm,
        nextTermKst: solar.nextTermDate ? solar.nextTermDate.toISOString() : null
      }
    };
  } catch (error) {
    console.error('사주 계산 오류:', error);
    return { error: error.message };
  }
}

/**
 * 절기 기준 연/월 — 출생 절대시각을 절입 절대시각과 직접 비교.
 * - 연도 경계: 그 해 입춘
 * - 월 경계: 전년/당해/차년 12절을 시각순 정렬 후 직전 절 탐색
 */
function toSolarTermDate(birthInstant, calYear) {
  const ipchunStr = SOLAR_TERMS_DATA[String(calYear)]
    && SOLAR_TERMS_DATA[String(calYear)]['입춘']
    && SOLAR_TERMS_DATA[String(calYear)]['입춘'].kst;
  if (!ipchunStr) throw new Error(`${calYear}년 입춘 절기 데이터가 없습니다.`);

  const sajuYear = birthInstant >= new Date(ipchunStr) ? calYear : calYear - 1;

  const events = [];
  for (const yr of [calYear - 1, calYear, calYear + 1]) {
    const yearData = SOLAR_TERMS_DATA[String(yr)];
    if (!yearData) continue;
    for (const termName of Object.keys(MONTH_TERMS)) {
      const rec = yearData[termName];
      if (rec && rec.kst) {
        events.push({ name: termName, monthOrder: MONTH_TERMS[termName], date: new Date(rec.kst) });
      }
    }
  }
  events.sort((a, b) => a.date - b.date);

  let curIdx = -1;
  for (let i = 0; i < events.length; i++) {
    if (events[i].date <= birthInstant) curIdx = i;
    else break;
  }
  if (curIdx === -1) throw new Error('출생 시각에 해당하는 절기 구간을 찾지 못했습니다.');

  const current = events[curIdx];
  const next = events[curIdx + 1] || null;

  return {
    year: sajuYear,
    monthOrder: current.monthOrder,
    currentTerm: current.name,
    currentTermDate: current.date,
    nextTerm: next ? next.name : null,
    nextTermDate: next ? next.date : null
  };
}

/** 연주(年柱) — 60갑자 순환 */
function calculateYearPillar(year) {
  const yearDiff = year - 1984; // 1984 = 갑자년
  const stemIndex = (yearDiff % 10 + 10) % 10;
  const branchIndex = (yearDiff % 12 + 12) % 12;
  return {
    stem: stemIndex,
    branch: branchIndex,
    stemName: HEAVENLY_STEMS[stemIndex],
    branchName: EARTHLY_BRANCHES[branchIndex],
    chinese: HEAVENLY_STEMS_CHI[stemIndex] + EARTHLY_BRANCHES_CHI[branchIndex],
    animal: EARTHLY_ANIMALS[branchIndex],
    stemElement: HEAVENLY_ELEMENTS[stemIndex],
    branchElement: EARTHLY_ELEMENTS[branchIndex]
  };
}

/** 월주(月柱) — 오호둔(五虎遁) */
function calculateMonthPillar(yearStem, monthOrder) {
  const monthBranch = monthOrder % 12;
  const inMonthStem = ((yearStem % 5) * 2 + 2) % 10; // 그 해 인월(寅月) 천간
  const monthStem = (inMonthStem + ((monthOrder - 2 + 12) % 12)) % 10;
  return {
    stem: monthStem,
    branch: monthBranch,
    stemName: HEAVENLY_STEMS[monthStem],
    branchName: EARTHLY_BRANCHES[monthBranch],
    chinese: HEAVENLY_STEMS_CHI[monthStem] + EARTHLY_BRANCHES_CHI[monthBranch],
    stemElement: HEAVENLY_ELEMENTS[monthStem],
    branchElement: EARTHLY_ELEMENTS[monthBranch]
  };
}

/**
 * 일주(日柱) — 60갑자 순환. 진태양시 기준 날짜를 쓴다.
 * 기준: 1970-01-01 = 신사일(辛巳日, index 17)
 * @param {'midnight'|'zi'} dayBoundary 조자시(자정 전환) / 야자시(23시 전환)
 */
function calculateDayPillar(year, month, day, hour, dayBoundary = 'midnight') {
  let daysSinceEpoch = Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
  if (dayBoundary === 'zi' && hour >= 23) daysSinceEpoch += 1; // 야자시: 23시부터 다음 날

  const sexagenary = ((daysSinceEpoch + 17) % 60 + 60) % 60;
  const stemIndex = sexagenary % 10;
  const branchIndex = sexagenary % 12;
  return {
    stem: stemIndex,
    branch: branchIndex,
    stemName: HEAVENLY_STEMS[stemIndex],
    branchName: EARTHLY_BRANCHES[branchIndex],
    chinese: HEAVENLY_STEMS_CHI[stemIndex] + EARTHLY_BRANCHES_CHI[branchIndex],
    stemElement: HEAVENLY_ELEMENTS[stemIndex],
    branchElement: EARTHLY_ELEMENTS[branchIndex]
  };
}

/** 시주(時柱) — 오서둔(五鼠遁). 진태양시 기준 시각을 쓴다. */
function calculateTimePillar(dayStem, hour) {
  const timeBranch = Math.floor((hour + 1) / 2) % 12; // 23~01시 = 자시(0)
  const timeStem = ((dayStem % 5) * 2 + timeBranch) % 10;
  return {
    stem: timeStem,
    branch: timeBranch,
    stemName: HEAVENLY_STEMS[timeStem],
    branchName: EARTHLY_BRANCHES[timeBranch],
    chinese: HEAVENLY_STEMS_CHI[timeStem] + EARTHLY_BRANCHES_CHI[timeBranch],
    stemElement: HEAVENLY_ELEMENTS[timeStem],
    branchElement: EARTHLY_ELEMENTS[timeBranch]
  };
}

/** 십신 분포 집계 — 천간 3개(일간 제외) + 지지 정기 4개 */
function aggregateTenGods(pillars, dayMaster) {
  const distribution = {};
  const add = (name) => { if (name) distribution[name] = (distribution[name] || 0) + 1; };

  Object.entries(pillars).forEach(([key, p]) => {
    if (key !== 'day') add(tenGodOf(dayMaster, p.stem).name);
    add(p.branchTenGod);
  });

  const sorted = Object.entries(distribution).sort((a, b) => b[1] - a[1]);
  return {
    distribution,
    present: sorted.map(([n]) => n),
    absent: TEN_GOD_NAMES.filter((g) => !distribution[g])
  };
}

/** 오행 분포 (천간 2점, 지지 겉오행 1점) */
function calculateFiveElements(pillars) {
  const elements = { '목': 0, '화': 0, '토': 0, '금': 0, '수': 0 };
  pillars.forEach((p) => {
    elements[HEAVENLY_ELEMENTS[p.stem]] += 2;
    elements[EARTHLY_ELEMENTS[p.branch]] += 1;
  });
  const total = Object.values(elements).reduce((s, v) => s + v, 0);
  const percentages = {};
  Object.keys(elements).forEach((el) => {
    percentages[el] = Math.round((elements[el] / total) * 100);
  });
  const strongest = Object.entries(percentages).sort((a, b) => b[1] - a[1])[0][0];
  const weakest = Object.entries(percentages).sort((a, b) => a[1] - b[1])[0][0];
  const deviation = Object.values(percentages).reduce((s, pct) => s + Math.abs(pct - 20), 0);
  return {
    distribution: elements,
    percentages,
    strongest,
    weakest,
    balance: Math.max(0, Math.round(100 - (deviation / 160) * 100))
  };
}

/**
 * 대운 — 대운수는 절입시각까지의 실제 일수 기반 (3일 = 1세).
 * 순행: 출생 → 다음 절입 / 역행: 직전 절입 → 출생
 */
function calculateLuck(monthPillar, yearStem, birthYear, gender, birthInstant, solar) {
  const age = Math.max(0, new Date().getFullYear() - birthYear);
  const isYangYear = yearStem % 2 === 0;
  const forward = (gender === 'M') === isYangYear; // 양남음녀 순행 / 음남양녀 역행

  let diffDays = null;
  if (forward && solar.nextTermDate) diffDays = (solar.nextTermDate - birthInstant) / MS_PER_DAY;
  else if (!forward && solar.currentTermDate) diffDays = (birthInstant - solar.currentTermDate) / MS_PER_DAY;

  const luckStart = (diffDays !== null && Number.isFinite(diffDays))
    ? Math.max(1, Math.round(diffDays / 3))
    : (forward ? 3 : 7); // 데이터 끝단 폴백

  const currentLuckPeriod = Math.max(0, Math.floor((age - luckStart) / 10));
  const step = forward ? currentLuckPeriod + 1 : -(currentLuckPeriod + 1);
  const currentLuckStem = ((monthPillar.stem + step) % 10 + 10) % 10;
  const currentLuckBranch = ((monthPillar.branch + step) % 12 + 12) % 12;

  const cycles = [];
  for (let i = 0; i < 8; i++) {
    const s = forward ? i + 1 : -(i + 1);
    const stem = ((monthPillar.stem + s) % 10 + 10) % 10;
    const branch = ((monthPillar.branch + s) % 12 + 12) % 12;
    cycles.push({
      startAge: luckStart + i * 10,
      endAge: luckStart + i * 10 + 9,
      startYear: birthYear + luckStart + i * 10,
      endYear: birthYear + luckStart + i * 10 + 9,
      stem,
      branch,
      chinese: HEAVENLY_STEMS_CHI[stem] + EARTHLY_BRANCHES_CHI[branch],
      korean: HEAVENLY_STEMS[stem] + EARTHLY_BRANCHES[branch],
      isCurrent: i === currentLuckPeriod
    });
  }

  return {
    direction: forward ? '순행' : '역행',
    startAge: luckStart,
    daysToTerm: diffDays !== null ? Math.round(diffDays * 100) / 100 : null,
    currentPeriod: currentLuckPeriod,
    currentAge: age,
    stem: currentLuckStem,
    branch: currentLuckBranch,
    chinese: HEAVENLY_STEMS_CHI[currentLuckStem] + EARTHLY_BRANCHES_CHI[currentLuckBranch],
    korean: HEAVENLY_STEMS[currentLuckStem] + EARTHLY_BRANCHES[currentLuckBranch],
    startYear: birthYear + luckStart + (currentLuckPeriod * 10),
    endYear: birthYear + luckStart + ((currentLuckPeriod + 1) * 10) - 1,
    cycles
  };
}

// ─────────────────────────────────────────────────────────────
// 내보내기
// ─────────────────────────────────────────────────────────────

const SajuEngine = {
  calculateSaju,
  setSolarTermsData, loadSolarTermsData,
  setLunarData, loadLunarData,
  lunarToSolar,
  resolveBirthTime,
  tenGodOf, getHiddenStems,
  HEAVENLY_STEMS, EARTHLY_BRANCHES,
  HEAVENLY_STEMS_CHI, EARTHLY_BRANCHES_CHI,
  HEAVENLY_ELEMENTS, EARTHLY_ELEMENTS,
  HEAVENLY_YIN_YANG, EARTHLY_YIN_YANG,
  EARTHLY_ANIMALS, HIDDEN_STEMS, TEN_GOD_NAMES,
  STANDARD_TIME_HISTORY, DST_PERIODS
};

if (typeof window !== 'undefined') {
  window.calculateSaju = calculateSaju;
  window.SajuEngine = SajuEngine;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = Object.assign({}, SajuEngine, {
    toSolarTermDate,
    calculateYearPillar, calculateMonthPillar,
    calculateDayPillar, calculateTimePillar,
    aggregateTenGods, calculateFiveElements, calculateLuck,
    equationOfTimeMinutes
  });
}
