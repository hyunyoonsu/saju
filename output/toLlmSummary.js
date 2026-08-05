/**
 * 전체 계산 결과 → LLM 해석용 축약본
 *
 * calculateSaju() 가 반환한 fullResult 는 감사·디버깅용 원본으로는 완전하지만
 * 그대로 프롬프트에 넣기엔 중복 필드와 메타데이터가 많다.
 * 이 모듈은 fullResult 를 읽기만 하고 원본을 변형하지 않는다.
 *
 * [빼는 것]
 *   · stem/branch 숫자 인덱스 (이름·한자가 이미 있음)
 *   · correction 세부 수치 → trueSolarTimeNote 한 줄로 대체
 *   · utcInstant, 절기 정밀 타임스탬프
 *   · relations 의 pillars(내부 키 배열) — pillarNames 로 충분
 *   · 신살 년지기준 (원본에만 유지)
 *   · luck.cycles 의 연도·숫자 인덱스 → range/ganji 문자열로 압축
 *
 * [반드시 남기는 것]
 *   valid / adjacent / complete / hasCenter / missing / nature
 *   — 해석 강도를 좌우하는 핵심 플래그라 하나도 빠지면 안 된다.
 */

(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(require('../core/saju-engine.js'));
  } else {
    root.SajuLlmSummary = factory(root.SajuEngine);
  }
})(typeof self !== 'undefined' ? self : this, function (engine) {
  'use strict';

  var B = engine.EARTHLY_BRANCHES;

  // 뒤 문장은 계산 근거가 아니라 데이터를 오독하지 말라는 지침이라 별도 필드로 빼지 않고 여기 싣는다.
  var DESIGN_NOTE =
    '위 데이터는 규칙으로 확정된 계산 결과다. 합의 화(化) 성립 여부, 신강신약, 용신, ' +
    '길흉 해석, 성격/직업/재물 등 판단은 이 데이터를 근거로 직접 수행하라. ' +
    'relations.summary 는 합·충·형·공망 4개만 집계한다 — 파와 해, 그리고 valid:false 인 ' +
    '가합·미성립은 유파 편차가 있어 집계에서만 뺀 것이고 항목 자체는 배열에 그대로 있으니, ' +
    '없는 것으로 취급하지 말고 missing 글자는 대운·세운 참고용으로 읽어라. ' +
    'fiveElements.percentages 는 천간·지지 표면 글자만 집계한 값이며 지장간은 포함하지 않는다.';

  var pad2 = function (n) { return String(n).padStart(2, '0'); };
  var hhmm = function (h, m) { return pad2(h) + ':' + pad2(m); };
  var ymd = function (y, m, d) { return y + '-' + pad2(m) + '-' + pad2(d); };

  /** 시각(0~23) → 시지 index. 23~01시 = 자시 */
  function timeBranchOf(hour) { return Math.floor((hour + 1) / 2) % 12; }

  /**
   * 진태양시 보정이 시지를 바꿨는지 한 줄로 요약.
   * 경계를 넘었으면 어느 시진으로 확정됐는지까지 밝힌다.
   */
  function buildTrueSolarNote(birthInfo, timeUnknown) {
    var inH = birthInfo.solar.hour, inM = birthInfo.solar.minute;
    var tsH = birthInfo.trueSolarTime.hour, tsM = birthInfo.trueSolarTime.minute;

    if (timeUnknown) {
      return '출생 시각 미상 — 정오(12:00) 가정으로 계산. 시지는 근거 없음.';
    }

    var before = timeBranchOf(inH), after = timeBranchOf(tsH);
    var base = '입력 ' + hhmm(inH, inM) + ' → 진태양시 ' + hhmm(tsH, tsM) + ' 보정 적용';

    if (before !== after) {
      return base + ' (시지가 ' + B[before] + '시가 아닌 ' + B[after] + '시로 확정됨)';
    }
    return base + ' (경계 변화 없음)';
  }

  /** 관계 항목에서 내부 키 배열(pillars)만 떼고 나머지는 전부 그대로 옮긴다 */
  function stripPillarKeys(entry) {
    var out = {};
    Object.keys(entry).forEach(function (k) {
      if (k === 'pillars') return;              // pillarNames 로 대체
      out[k] = entry[k];
    });
    return out;
  }

  function stripList(arr) {
    return (arr || []).map(stripPillarKeys);
  }

  /** 기둥 하나를 축약 */
  function compactPillar(p, key, rel) {
    var out = {
      ganji: p.chinese,
      stem: p.stemName + '(' + p.stemElement + ')',
      branch: p.branchName + '(' + p.branchElement + ')'
    };
    if (p.animal) out.animal = p.animal;        // 연주에만 있음

    out.stemTenGod = p.stemTenGod;
    out.branchTenGod = p.branchTenGod;
    out.hiddenStems = p.hiddenStems.map(function (h) {
      return { role: h.role, stem: h.stemName + '(' + h.element + ')', tenGod: h.tenGod };
    });
    out.twelveStage = rel['십이운성'][key];
    out.twelveSinsal = rel['신살']['일지기준'] ? (rel['신살']['일지기준'].byPillar[key] || null) : null;
    return out;
  }

  /**
   * @param {object} full  calculateSaju() 반환값 (relations 포함)
   * @param {object} [meta] { name, birthplace, timeUnknown }
   * @returns {object} LLM 프롬프트용 축약본
   */
  function toLlmSummary(full, meta) {
    if (!full || !full.pillars) throw new Error('[toLlmSummary] pillars 가 없는 결과입니다.');
    if (!full.relations) throw new Error('[toLlmSummary] relations 가 없습니다. includeRelations 를 끄지 마세요.');

    var m = meta || {};
    var bi = full.birthInfo;
    var rel = full.relations;
    var timeUnknown = !!m.timeUnknown;

    // ── input ──
    var input = { calendar: bi.calendar };
    if (bi.calendar === 'lunar' && bi.lunar) {
      input.date = ymd(bi.lunar.year, bi.lunar.month, bi.lunar.day);
      input.isLeapMonth = !!bi.lunar.isLeapMonth;                    // 윤달 정보는 빠지면 안 된다
      input.solarDate = ymd(bi.solar.year, bi.solar.month, bi.solar.day);
    } else {
      input.date = ymd(bi.solar.year, bi.solar.month, bi.solar.day);
    }
    input.time = timeUnknown ? '미상' : hhmm(bi.solar.hour, bi.solar.minute);
    input.gender = bi.gender;

    // ── pillars ──
    var pillars = {};
    ['year', 'month', 'day', 'time'].forEach(function (k) {
      if (full.pillars[k]) pillars[k] = compactPillar(full.pillars[k], k, rel);
    });

    // ── relations — 플래그는 하나도 빼지 않는다 ──
    var relations = {
      '육합': stripList(rel.branches['육합']),
      '삼합': stripList(rel.branches['삼합']),
      '방합': stripList(rel.branches['방합']),
      '충': stripList(rel.branches['충']),
      '형': stripList(rel.branches['형']),
      '파': stripList(rel.branches['파']),
      '해': stripList(rel.branches['해']),
      '천간합': stripList(rel.stems['합']),
      '천간충': stripList(rel.stems['충']),
      '공망': rel['공망'] ? {
        '순': rel['공망']['순'],
        '글자': rel['공망'].branches,
        '해당기둥': rel['공망'].hitPillarNames
      } : null,
      summary: rel.summary        // valid:false 와 파·해는 이미 집계에서 빠져 있다
    };

    // ── 신살 — 일지기준만, 기둥별로 펼침 ──
    var sinsal = [];
    var st = rel['신살']['일지기준'];
    if (st) {
      st.list.forEach(function (e) {
        e.pillarNames.forEach(function (pn) {
          var item = { name: e.name, nature: e.nature, pillar: pn };
          if (e.alias) item.alias = e.alias;    // 연살=도화살 — 이름만으론 안 통할 수 있어 남김
          sinsal.push(item);
        });
      });
    }

    // ── 대운 ──
    var lk = full.luck;
    var curStart = lk.startAge + lk.currentPeriod * 10;
    var luck = {
      direction: lk.direction,
      startAge: lk.startAge,
      currentAge: lk.currentAge,
      // 대운 전환은 생일 기준이라 연도가 아닌 정확한 날짜 범위로 낸다.
      // current 와 cycles 의 필드 모양을 맞춘다 — 한쪽만 날짜가 빠지면 안 된다.
      current: {
        ganji: lk.korean,
        tenGod: lk.tenGod,
        range: curStart + '~' + (curStart + 9) + '세',
        dates: lk.startDate + '~' + lk.endDate
      },
      cycles: lk.cycles.map(function (c) {
        return {
          range: c.startAge + '-' + c.endAge + '세',
          dates: c.startDate + '~' + c.endDate,
          ganji: c.korean,
          tenGod: c.tenGod          // 대운 흐름 해석용 — LLM 이 직접 계산하지 않게 미리 붙여 보낸다
        };
      })
    };

    var day = full.pillars.day;

    return {
      meta: {
        name: m.name || null,
        birthplace: m.birthplace || null,
        timeUnknown: timeUnknown
      },
      input: input,
      sajuString: full.sajuString,
      dayMaster: day.stemName + '(' + day.chinese.charAt(0) + ', ' + day.stemElement + ')',
      pillars: pillars,
      tenGods: {
        distribution: full.tenGods.distribution,
        absent: full.tenGods.absent
      },
      fiveElements: {
        percentages: full.fiveElements.percentages,
        strongest: full.fiveElements.strongest,
        weakest: full.fiveElements.weakest,
        balance: full.fiveElements.balance
      },
      relations: relations,
      sinsal: sinsal,
      luck: luck,
      solarTerm: {
        sajuYear: full.solarTerm.sajuYear,
        monthOrder: full.solarTerm.monthOrder,
        term: full.solarTerm.currentTerm
      },
      trueSolarTimeNote: buildTrueSolarNote(bi, timeUnknown),
      _designNote: DESIGN_NOTE
    };
  }

  // buildTrueSolarNote 는 report.js 도 그대로 쓴다.
  // 터미널에 찍히는 문장과 LLM 이 읽는 문장이 한 글자도 달라지면 안 되므로 판정을 두 벌 두지 않는다.
  return {
    toLlmSummary: toLlmSummary,
    DESIGN_NOTE: DESIGN_NOTE,
    timeBranchOf: timeBranchOf,
    buildTrueSolarNote: buildTrueSolarNote
  };
});
