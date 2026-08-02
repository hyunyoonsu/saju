/**
 * 사주 API 레이어 (Saju API Layer)
 *
 * saju-engine.js 의 calculateSaju() 를 그대로 호출하되,
 *   · 초기화 전 호출을 막고 (동기 가드)
 *   · 사용자에게 그대로 보여줄 수 있도록 에러 메시지만 다듬는다.
 *
 * 계산 결과(pillars/tenGods/fiveElements/luck/...)는 엔진 출력을 손대지 않고 그대로 전달한다.
 * 엔진 자체는 수정하지 않는다 — 메시지 정제는 전부 이 레이어에서만 일어난다.
 */

(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(require('./sajuInit.js'), require('./saju-relations.js'));
  } else {
    root.SajuApi = factory(root.SajuInit, root.SajuRelations);
  }
})(typeof self !== 'undefined' ? self : this, function (sajuInit, relations) {
  'use strict';

  var engine = sajuInit.engine;

  /** "1900~2050" 처럼 실제 로드된 음력 데이터 범위를 문자열로 */
  function lunarRangeLabel() {
    var m = sajuInit.getMeta();
    if (!m) return '1900~2050';
    return m.lunar.minYear + '~' + m.lunar.maxYear;
  }

  /** "1900년 1월 ~ 2050년 10월" — 마지막 해가 연중 일부까지만 있을 때 쓴다 */
  function lunarDetailRangeLabel() {
    var m = sajuInit.getMeta();
    if (!m) return '1900년 1월 ~ 2050년 10월';
    return m.lunar.minYear + '년 1월 ~ ' + m.lunar.maxYear + '년 ' + m.lunar.lastAvailableMonth + '월';
  }

  var OUT_OF_RANGE_YEAR = function () {
    return '지원 범위를 벗어난 음력 연도입니다 (' + lunarRangeLabel() + ')';
  };

  /**
   * 음력 입력 사전 검증 — 엔진에 넣기 전에 범위부터 걸러 명확한 메시지를 준다.
   * @returns {string|null} 에러 메시지 (문제 없으면 null)
   */
  function validateLunarInput(input) {
    var m = sajuInit.getMeta();
    if (!m) return null;

    var year = Number(input.year);
    var month = Number(input.month);
    if (!Number.isFinite(year)) return null; // 형식 오류는 엔진 메시지에 맡긴다

    if (year < m.lunar.minYear || year > m.lunar.maxYear) {
      return OUT_OF_RANGE_YEAR();
    }
    // 마지막 해는 연중 일부 달까지만 존재 (예: 2050년은 10월까지)
    if (year === m.lunar.maxYear
        && Number.isFinite(month)
        && m.lunar.lastAvailableMonth != null
        && month > m.lunar.lastAvailableMonth) {
      return '지원 범위를 벗어난 음력 날짜입니다 (' + lunarDetailRangeLabel() + ')';
    }
    return null;
  }

  var MS_DAY = 24 * 60 * 60 * 1000;
  var pad2 = function (n) { return String(n).padStart(2, '0'); };
  var fmtDate = function (dt) {
    return dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
  };

  /** 생일에 n년 더하기. 2/29 생은 비윤년에 2/28 로 맞춘다 */
  function addYears(y, m, d, n) {
    var dt = new Date(Date.UTC(y + n, m - 1, d));
    if (dt.getUTCMonth() !== (m - 1 + 12) % 12) dt.setUTCDate(0); // 밀렸으면 그 달 마지막 날로
    return dt;
  }

  /**
   * 대운 구간의 정확한 날짜 범위.
   * 대운 전환은 생일에 일어나므로 startAge 생일 ~ (endAge+1) 생일 전날 이다.
   * 엔진의 startYear/endYear 는 '그 나이가 되는 해'라서 달력 연도와 한 해씩 어긋난다.
   */
  function cycleDates(birth, startAge, endAge) {
    var s = addYears(birth.year, birth.month, birth.day, startAge);
    var e = new Date(addYears(birth.year, birth.month, birth.day, endAge + 1).getTime() - MS_DAY);
    return { startDate: fmtDate(s), endDate: fmtDate(e) };
  }

  /**
   * 대운 현재 구간 보정.
   *
   * 엔진의 calculateLuck() 은 birthYear 만 받아 나이를 '현재연도 − 출생연도' 로 잡는다.
   * 생일이 아직 안 지난 사람은 한 살 많게 계산돼 대운이 한 구간 앞서 나간다.
   * (예: 2001-10-23 생, 오늘 2026-07-31 → 만 24세인데 25세로 잡혀 을미 대운으로 넘어감)
   *
   * 엔진은 월/일을 받지 못해 여기서 고칠 수 없으므로, 생년월일 전체를 가진 이 레이어에서
   * 만 나이를 다시 구해 cycles 에서 맞는 구간을 고른다.
   * 간지는 엔진이 만든 cycles 값을 그대로 쓴다 — 대운 계산을 재구현하지 않는다.
   */
  function correctLuckAge(result, today) {
    var lk = result && result.luck;
    if (!lk || !Array.isArray(lk.cycles) || !result.birthInfo) return result;

    var b = result.birthInfo.solar;
    var now = today || new Date();

    var age = now.getFullYear() - b.year;
    var m = now.getMonth() + 1, d = now.getDate();
    if (m < b.month || (m === b.month && d < b.day)) age -= 1;   // 생일 전이면 한 살 빼기
    age = Math.max(0, age);

    var period = Math.max(0, Math.floor((age - lk.startAge) / 10));

    lk.currentAge = age;
    lk.currentPeriod = period;
    lk.ageBasis = '만 나이 (생일 경과 반영)';
    lk.started = age >= lk.startAge;      // 대운 시작 전이면 false

    // 각 구간에 생일 기준 정확한 날짜 범위와 대운 천간의 십신을 붙인다.
    // 십신은 엔진의 tenGodOf 를 그대로 재사용한다 — 계산식을 여기 다시 짜지 않는다.
    var dm = result.dayMaster;
    lk.cycles.forEach(function (c, i) {
      var dt = cycleDates(b, c.startAge, c.endAge);
      c.startDate = dt.startDate;
      c.endDate = dt.endDate;
      c.isCurrent = (i === period);
      if (dm != null && engine && typeof engine.tenGodOf === 'function') {
        c.tenGod = engine.tenGodOf(dm, c.stem).name;
      }
    });

    var cur = lk.cycles[period];
    if (cur) {
      lk.stem = cur.stem;
      lk.branch = cur.branch;
      lk.chinese = cur.chinese;
      lk.korean = cur.korean;
      lk.tenGod = cur.tenGod;
      lk.startYear = cur.startYear;
      lk.endYear = cur.endYear;
      lk.startDate = cur.startDate;
      lk.endDate = cur.endDate;
    } else {
      lk.beyondCycles = true;             // 8주기(약 80년) 밖 — 표에 없는 구간
    }

    return result;
  }

  /** 엔진이 돌려준 에러 메시지를 사용자용 문구로 정제 */
  function refineErrorMessage(message, input) {
    if (!message) return message;

    // "2051년 음력 데이터가 없습니다." → 범위 안내
    if (/음력 데이터가 없습니다/.test(message)) {
      return OUT_OF_RANGE_YEAR();
    }
    // "음력 데이터가 로드되지 않았습니다..." → 초기화 누락
    if (/데이터가 로드되지 않았습니다/.test(message)) {
      return '사주 데이터가 초기화되지 않았습니다. 서버 시작 시 init() 을 await 했는지 확인하세요.';
    }
    // "2033년 윤5월이 존재하지 않습니다." — 이미 충분히 명확하므로 그대로 둔다.
    return message;
  }

  /**
   * 사주 계산 — calculateSaju() 의 얇은 래퍼.
   * @param {object} input calculateSaju 와 동일한 입력
   * @param {boolean} [input.includeRelations=true] 형충회합·공망·십이운성 부착 여부
   * @returns {object} 엔진 결과 + relations, 또는 { error: '사용자용 메시지' }
   */
  function calculateSaju(input) {
    sajuInit.assertInitialized();

    var payload = input || {};

    if (payload.calendar === 'lunar') {
      var pre = validateLunarInput(payload);
      if (pre) return { error: pre };
    }

    var result = engine.calculateSaju(payload);
    if (result && result.error) {
      return { error: refineErrorMessage(result.error, payload) };
    }

    // 대운 현재 구간을 만 나이 기준으로 바로잡는다 (엔진은 연도차만 씀)
    correctLuckAge(result, payload._today);

    // 관계 판정은 순수 후처리 — 엔진 출력은 그대로 두고 relations 키만 덧붙인다.
    if (payload.includeRelations !== false && relations && result && result.pillars) {
      result.relations = relations.analyzeRelations(result);
    }
    return result;
  }

  return {
    calculateSaju: calculateSaju,
    correctLuckAge: correctLuckAge,
    validateLunarInput: validateLunarInput,
    refineErrorMessage: refineErrorMessage,
    lunarRangeLabel: lunarRangeLabel
  };
});
