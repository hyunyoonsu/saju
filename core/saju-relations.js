/**
 * 지지·천간 관계 판정 모듈 (Saju Relations)
 *
 * saju-engine.js 의 계산 결과를 받아 "규칙으로 확정되는 관계"만 덧붙인다.
 * 엔진 파일은 건드리지 않는다 — 순수 후처리(additive)다.
 *
 * [판정 범위]
 *   지지 : 육합 / 삼합(+반합) / 방합 / 충 / 형 / 파 / 해
 *   천간 : 합(5) / 충(4)
 *   공망 : 일주 순(旬) 기준
 *   십이운성 : 일간 기준, 음간역행(陰干逆行)
 *   신살 : 역마 / 도화 / 화개 (삼합국 파생 — 년지·일지 기준)
 *
 * [경계 — 반드시 지킬 것]
 * 이 모듈은 "무엇이 성립하는가"만 낸다. "그래서 어떻게 되는가"는 내지 않는다.
 *   · 합의 화(化) 원소는 후보값일 뿐, 화(化) 성립 여부는 판정하지 않는다.
 *     (화(化)는 월령·투출 등 조건이 걸리는 해석 영역이다)
 *   · 합이 충을 해소했는지(탐합망충), 충이 길한지 흉한지도 판정하지 않는다.
 *   · 십이운성으로 신강/신약을 판단하지 않는다.
 * 전부 상위 해석 계층(LLM 등)의 몫이다.
 */

(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(require('./saju-engine.js'));
  } else {
    root.SajuRelations = factory(root.SajuEngine);
  }
})(typeof self !== 'undefined' ? self : this, function (engine) {
  'use strict';

  var B = engine.EARTHLY_BRANCHES;   // 자축인묘진사오미신유술해
  var S = engine.HEAVENLY_STEMS;     // 갑을병정무기경신임계

  var PILLAR_KEYS = ['year', 'month', 'day', 'time'];
  var PILLAR_NAMES = { year: '년주', month: '월주', day: '일주', time: '시주' };

  // ─────────────────────────────────────────────────────────
  // 관계 테이블 (지지 index: 자0 축1 인2 묘3 진4 사5 오6 미7 신8 유9 술10 해11)
  // ─────────────────────────────────────────────────────────

  /** 육합(六合) — 화(化) 원소는 후보값 */
  var SIX_HARMONY = [
    { a: 0,  b: 1,  transform: '토' },   // 자축
    { a: 2,  b: 11, transform: '목' },   // 인해
    { a: 3,  b: 10, transform: '화' },   // 묘술
    { a: 4,  b: 9,  transform: '금' },   // 진유
    { a: 5,  b: 8,  transform: '수' },   // 사신
    { a: 6,  b: 7,  transform: '화',     // 오미
      transformNote: '오미합의 화(化)는 유파에 따라 토(土) 또는 불화(不化)로도 본다.' }
  ];

  /** 삼합(三合) 4국 — center = 왕지(旺支) */
  var THREE_HARMONY = [
    { name: '수국', members: [8, 0, 4],  center: 0,  element: '수' },  // 신자진
    { name: '목국', members: [11, 3, 7], center: 3,  element: '목' },  // 해묘미
    { name: '화국', members: [2, 6, 10], center: 6,  element: '화' },  // 인오술
    { name: '금국', members: [5, 9, 1],  center: 9,  element: '금' }   // 사유축
  ];

  /** 방합(方合) 4국 — center = 왕지(旺支). 방합은 왕지가 그 계절 기운 자체다 */
  var DIRECTION_HARMONY = [
    { name: '목방', members: [2, 3, 4],   center: 3, element: '목' },  // 인묘진
    { name: '화방', members: [5, 6, 7],   center: 6, element: '화' },  // 사오미
    { name: '금방', members: [8, 9, 10],  center: 9, element: '금' },  // 신유술
    { name: '수방', members: [11, 0, 1],  center: 0, element: '수' }   // 해자축
  ];

  /** 충(沖) 6쌍 — 지지 index 차 6 */
  var BRANCH_CLASH = [[0, 6], [1, 7], [2, 8], [3, 9], [4, 10], [5, 11]];

  /** 삼형(三刑) */
  var TRIPLE_PUNISH = [
    { name: '인사신', members: [2, 5, 8],  alias: '무은지형(無恩之刑)' },
    { name: '축술미', members: [1, 10, 7], alias: '지세지형(持勢之刑)' }
  ];
  /** 상형(相刑) — 자묘 */
  var MUTUAL_PUNISH = { name: '자묘', members: [0, 3], alias: '무례지형(無禮之刑)' };
  /** 자형(自刑) */
  var SELF_PUNISH = [4, 6, 9, 11]; // 진진 오오 유유 해해

  /** 파(破) 6쌍 */
  var BRANCH_DESTRUCTION = [[0, 9], [6, 3], [8, 5], [2, 11], [10, 7], [4, 1]];
  /** 해(害) 6쌍 */
  var BRANCH_HARM = [[0, 7], [1, 6], [2, 5], [3, 4], [8, 11], [9, 10]];

  /** 천간합(天干合) 5쌍 — 천간 index 차 5 */
  var STEM_HARMONY = [
    { a: 0, b: 5, transform: '토' },  // 갑기
    { a: 1, b: 6, transform: '금' },  // 을경
    { a: 2, b: 7, transform: '수' },  // 병신
    { a: 3, b: 8, transform: '목' },  // 정임
    { a: 4, b: 9, transform: '화' }   // 무계
  ];
  /** 천간충(天干沖) 4쌍 — 무·기토는 충이 없다 (무갑·기을을 넣는 소수설은 제외) */
  var STEM_CLASH = [[0, 6], [1, 7], [2, 8], [3, 9]];

  // ─────────────────────────────────────────────────────────
  // 십이운성 — 음간역행(陰干逆行)
  // ─────────────────────────────────────────────────────────

  var TWELVE_STAGES = [
    '장생', '목욕', '관대', '건록', '제왕', '쇠',
    '병', '사', '묘', '절', '태', '양'
  ];

  /**
   * 일간별 장생지와 진행 방향.
   * 양간은 순행, 음간은 역행한다. (연해자평·삼명통회 계열)
   * 검산: 이 표대로 4번째 단계(건록)를 뽑으면 각 천간의 록(祿) 자리와 일치한다.
   *   갑→인, 을→묘, 병/무→사, 정/기→오, 경→신, 신→유, 임→해, 계→자
   */
  var LIFE_STAGE_ORIGIN = [
    { birth: 11, forward: true  },  // 갑 — 해
    { birth: 6,  forward: false },  // 을 — 오
    { birth: 2,  forward: true  },  // 병 — 인
    { birth: 9,  forward: false },  // 정 — 유
    { birth: 2,  forward: true  },  // 무 — 인
    { birth: 9,  forward: false },  // 기 — 유
    { birth: 5,  forward: true  },  // 경 — 사
    { birth: 0,  forward: false },  // 신 — 자
    { birth: 8,  forward: true  },  // 임 — 신
    { birth: 3,  forward: false }   // 계 — 묘
  ];

  var LIFE_STAGE_CONVENTION = '음간역행';

  /** 일간(stem)이 지지(branch)에서 갖는 십이운성 단계 */
  function lifeStageOf(stem, branch) {
    var o = LIFE_STAGE_ORIGIN[stem];
    var k = o.forward
      ? ((branch - o.birth) % 12 + 12) % 12
      : ((o.birth - branch) % 12 + 12) % 12;
    return TWELVE_STAGES[k];
  }

  // ─────────────────────────────────────────────────────────
  // 공망(空亡)
  // ─────────────────────────────────────────────────────────

  var SUN_NAMES = ['갑자순', '갑술순', '갑신순', '갑오순', '갑진순', '갑인순'];

  /** 천간·지지 index 로부터 60갑자 index (0~59) 복원 */
  function sexagenaryIndex(stem, branch) {
    for (var i = 0; i < 60; i++) {
      if (i % 10 === stem && i % 12 === branch) return i;
    }
    return -1; // 60갑자에 없는 조합 (정상 입력에서는 발생하지 않음)
  }

  /**
   * 공망 — 일주가 속한 순(旬)에서 빠진 지지 2개.
   * 순 index j 에 대해 (10-2j) mod 12, (11-2j) mod 12
   *   갑자순→술해, 갑술순→신유, 갑신순→오미 ...
   */
  function voidBranchesOf(stem, branch) {
    var i = sexagenaryIndex(stem, branch);
    if (i < 0) return null;
    var j = Math.floor(i / 10);
    return {
      sunName: SUN_NAMES[j],
      branches: [((10 - 2 * j) % 12 + 12) % 12, ((11 - 2 * j) % 12 + 12) % 12]
    };
  }

  // ─────────────────────────────────────────────────────────
  // 유틸
  // ─────────────────────────────────────────────────────────

  function isAdjacent(k1, k2) {
    return Math.abs(PILLAR_KEYS.indexOf(k1) - PILLAR_KEYS.indexOf(k2)) === 1;
  }

  /** 네 기둥을 (key, stem, branch) 목록으로 */
  function pillarList(pillars) {
    return PILLAR_KEYS
      .filter(function (k) { return pillars[k]; })
      .map(function (k) {
        return { key: k, name: PILLAR_NAMES[k], stem: pillars[k].stem, branch: pillars[k].branch };
      });
  }

  /** 모든 기둥 쌍 (6개) */
  function eachPair(list, fn) {
    for (var i = 0; i < list.length; i++) {
      for (var j = i + 1; j < list.length; j++) fn(list[i], list[j]);
    }
  }

  function matchPair(tableRow, v1, v2) {
    var a = tableRow[0], b = tableRow[1];
    return (v1 === a && v2 === b) || (v1 === b && v2 === a);
  }

  /**
   * 쌍 관계 항목.
   * pair 는 기둥 순서가 아니라 관례 순서(테이블 정의 순)로 낸다 — '신을충'이 아니라 '을신충',
   * '축자합'이 아니라 '자축합'. pillarNames 도 pair 와 짝이 맞게 같이 뒤집는다.
   */
  function pairEntry(row, p1, p2, idxOf, nameOf, extra) {
    var a = p1, b = p2;
    if (row && idxOf(a) !== row[0]) { a = p2; b = p1; }
    var e = {
      pair: [nameOf(a), nameOf(b)],
      pillars: [a.key, b.key],
      pillarNames: [a.name, b.name],
      adjacent: isAdjacent(a.key, b.key)
    };
    if (extra) {
      Object.keys(extra).forEach(function (k) { e[k] = extra[k]; });
    }
    return e;
  }

  var branchOf = function (p) { return B[p.branch]; };
  var stemOf = function (p) { return S[p.stem]; };
  var branchIdx = function (p) { return p.branch; };
  var stemIdx = function (p) { return p.stem; };

  // ─────────────────────────────────────────────────────────
  // 지지 관계 판정
  // ─────────────────────────────────────────────────────────

  /**
   * 삼합·방합 공통 판정.
   *
   * 성립 규칙 (두 국 동일):
   *   3글자 전부            → full   (valid: true)
   *   왕지 + 생지/고지      → half   (valid: true)
   *   왕지 없이 2글자        → invalid (valid: false)  ← 합으로 인정하지 않는다
   *
   * valid:false 도 버리지 않고 남긴다. 대신 이름을 '가합'/'미성립'로 달고
   * missing 에 빠진 글자를 채워, 대운·세운에서 무엇이 오면 완성되는지 알 수 있게 한다.
   * 인정 여부 판단 자체는 상위 해석 계층의 몫이다.
   */
  function analyzeGroup(g, list, labels) {
    var found = g.members.map(function (bi) {
      return { branch: bi, hits: list.filter(function (p) { return p.branch === bi; }) };
    });
    var present = found.filter(function (f) { return f.hits.length > 0; });
    if (present.length < 2) return null;

    var pillars = [];
    present.forEach(function (f) { f.hits.forEach(function (p) { pillars.push(p); }); });

    var complete = present.length === 3;
    var hasCenter = present.some(function (f) { return f.branch === g.center; });
    var valid = complete || hasCenter;

    return {
      type: complete ? labels.full : (hasCenter ? labels.half : labels.invalid),
      valid: valid,
      complete: complete,
      hasCenter: hasCenter,
      group: g.name,
      element: g.element,
      centerBranch: B[g.center],
      members: present.map(function (f) { return B[f.branch]; }),
      missing: found
        .filter(function (f) { return f.hits.length === 0; })
        .map(function (f) { return B[f.branch]; }),
      pillars: pillars.map(function (p) { return p.key; }),
      pillarNames: pillars.map(function (p) { return p.name; }),
      adjacent: pillars.length === 2 ? isAdjacent(pillars[0].key, pillars[1].key) : null
    };
  }

  function analyzeBranches(list) {
    var out = { 육합: [], 삼합: [], 방합: [], 충: [], 형: [], 파: [], 해: [] };

    // 쌍 기반 — 육합 / 충 / 파 / 해 / 상형
    eachPair(list, function (p1, p2) {
      SIX_HARMONY.forEach(function (h) {
        if (matchPair([h.a, h.b], p1.branch, p2.branch)) {
          var extra = { transform: h.transform };
          if (h.transformNote) extra.transformNote = h.transformNote;
          out['육합'].push(pairEntry([h.a, h.b], p1, p2, branchIdx, branchOf, extra));
        }
      });
      BRANCH_CLASH.forEach(function (c) {
        if (matchPair(c, p1.branch, p2.branch)) out['충'].push(pairEntry(c, p1, p2, branchIdx, branchOf));
      });
      BRANCH_DESTRUCTION.forEach(function (c) {
        if (matchPair(c, p1.branch, p2.branch)) out['파'].push(pairEntry(c, p1, p2, branchIdx, branchOf));
      });
      BRANCH_HARM.forEach(function (c) {
        if (matchPair(c, p1.branch, p2.branch)) out['해'].push(pairEntry(c, p1, p2, branchIdx, branchOf));
      });
      if (matchPair(MUTUAL_PUNISH.members, p1.branch, p2.branch)) {
        out['형'].push(pairEntry(MUTUAL_PUNISH.members, p1, p2, branchIdx, branchOf, {
          type: '상형', name: MUTUAL_PUNISH.name, alias: MUTUAL_PUNISH.alias, complete: true
        }));
      }
    });

    // 자형 — 같은 지지가 2개 이상
    SELF_PUNISH.forEach(function (bi) {
      var hits = list.filter(function (p) { return p.branch === bi; });
      if (hits.length >= 2) {
        out['형'].push({
          type: '자형',
          name: B[bi] + B[bi],
          alias: '자형(自刑)',
          complete: true,
          members: hits.map(branchOf),
          pillars: hits.map(function (p) { return p.key; }),
          pillarNames: hits.map(function (p) { return p.name; }),
          adjacent: hits.length === 2 ? isAdjacent(hits[0].key, hits[1].key) : null
        });
      }
    });

    // 삼형 — 3개 다 있으면 완성, 2개면 부분(complete:false)
    TRIPLE_PUNISH.forEach(function (t) {
      var found = t.members.map(function (bi) {
        return { branch: bi, hits: list.filter(function (p) { return p.branch === bi; }) };
      });
      var present = found.filter(function (f) { return f.hits.length > 0; });
      if (present.length < 2) return;

      var pillars = [];
      present.forEach(function (f) {
        f.hits.forEach(function (p) { pillars.push(p); });
      });
      out['형'].push({
        type: '삼형',
        name: t.name,
        alias: t.alias,
        complete: present.length === 3,
        members: present.map(function (f) { return B[f.branch]; }),
        pillars: pillars.map(function (p) { return p.key; }),
        pillarNames: pillars.map(function (p) { return p.name; }),
        adjacent: pillars.length === 2 ? isAdjacent(pillars[0].key, pillars[1].key) : null
      });
    });

    // 삼합 / 방합 — 판정 규칙이 동일하므로 반드시 같은 함수를 통과시킨다.
    // (예전에는 두 벌로 복사돼 있어서 방합 쪽만 왕지 검사가 누락돼 있었다)
    THREE_HARMONY.forEach(function (g) {
      var e = analyzeGroup(g, list, { full: '삼합', half: '반합', invalid: '가합' });
      if (e) out['삼합'].push(e);
    });
    DIRECTION_HARMONY.forEach(function (g) {
      var e = analyzeGroup(g, list, { full: '방합', half: '반방합', invalid: '미성립' });
      if (e) out['방합'].push(e);
    });

    return out;
  }

  // ─────────────────────────────────────────────────────────
  // 천간 관계 판정
  // ─────────────────────────────────────────────────────────

  function analyzeStems(list) {
    var out = { 합: [], 충: [] };

    eachPair(list, function (p1, p2) {
      STEM_HARMONY.forEach(function (h) {
        if (matchPair([h.a, h.b], p1.stem, p2.stem)) {
          out['합'].push(pairEntry([h.a, h.b], p1, p2, stemIdx, stemOf,
            { transform: h.transform, contested: false }));
        }
      });
      STEM_CLASH.forEach(function (c) {
        if (matchPair(c, p1.stem, p2.stem)) out['충'].push(pairEntry(c, p1, p2, stemIdx, stemOf));
      });
    });

    // 쟁합/투합 — 한 기둥의 천간이 둘 이상과 합을 이루면 contested
    var involved = {};
    out['합'].forEach(function (e) {
      e.pillars.forEach(function (k) { involved[k] = (involved[k] || 0) + 1; });
    });
    out['합'].forEach(function (e) {
      e.contested = e.pillars.some(function (k) { return involved[k] > 1; });
    });

    return out;
  }

  // ─────────────────────────────────────────────────────────
  // 십이신살(十二神殺) — 삼합국 기준 12칸 표
  // ─────────────────────────────────────────────────────────

  /**
   * 12신살 이름 (표의 행 순서 — 겁살부터 화개살까지 고정)
   * nature 는 길/흉 태그만 단다. 구체적 해석 문구는 엔진이 내지 않는다.
   * ※ 지살·역마살·화개살을 중립으로 보는 시각도 있으나, 여기서는
   *   "장성살·반안살만 길, 나머지 흉" 규칙을 그대로 따른다.
   */
  var SINSAL_ROWS = [
    { name: '겁살',   nature: '흉' },
    { name: '재살',   nature: '흉', alias: '수옥살' },
    { name: '천살',   nature: '흉' },
    { name: '지살',   nature: '흉' },
    { name: '연살',   nature: '흉', alias: '도화살' },
    { name: '월살',   nature: '흉' },
    { name: '망신살', nature: '흉' },
    { name: '장성살', nature: '길' },
    { name: '반안살', nature: '길' },
    { name: '역마살', nature: '흉' },
    { name: '육해살', nature: '흉' },
    { name: '화개살', nature: '흉' }
  ];

  /**
   * 12신살 표 — 삼합국별 열(column). 배열 index = SINSAL_ROWS index.
   * 값은 지지 index (자0 축1 인2 묘3 진4 사5 오6 미7 신8 유9 술10 해11).
   *
   *   신살      寅午戌 申子辰 巳酉丑 亥卯未
   *   겁살       亥     巳     寅     申
   *   재살       子     午     卯     酉
   *   천살       丑     未     辰     戌
   *   지살       寅     申     巳     亥
   *   연살(도화) 卯     酉     午     子
   *   월살       辰     戌     未     丑
   *   망신살     巳     亥     申     寅
   *   장성살     午     子     酉     卯
   *   반안살     未     丑     戌     辰
   *   역마살     申     寅     亥     巳
   *   육해살     酉     卯     子     午
   *   화개살     戌     辰     丑     未
   */
  var SINSAL_TABLE = {
    화국: { chinese: '寅午戌', column: [11, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
    수국: { chinese: '申子辰', column: [5, 6, 7, 8, 9, 10, 11, 0, 1, 2, 3, 4] },
    금국: { chinese: '巳酉丑', column: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 0, 1] },
    목국: { chinese: '亥卯未', column: [8, 9, 10, 11, 0, 1, 2, 3, 4, 5, 6, 7] }
  };

  /** 기준 지지가 속한 삼합국 이름 (인오술→화국 …) */
  function groupOfBranch(refBranch) {
    for (var i = 0; i < THREE_HARMONY.length; i++) {
      if (THREE_HARMONY[i].members.indexOf(refBranch) !== -1) return THREE_HARMONY[i].name;
    }
    return null;
  }

  /** 기준 지지 기준으로 어떤 지지가 어느 신살인지 (지지 → 신살명) */
  function sinsalOf(refBranch, targetBranch) {
    var g = groupOfBranch(refBranch);
    if (!g) return null;
    var col = SINSAL_TABLE[g].column;
    var row = col.indexOf(targetBranch);
    return row === -1 ? null : SINSAL_ROWS[row].name;
  }

  /**
   * 12신살 판정.
   * 기준 지지의 삼합국 열에서 12행을 전부 순회하고,
   * 원국 네 지지에 실제로 존재하는 신살만 list 에 담는다.
   */
  function buildSinsal(refKey, list, byKey) {
    var ref = byKey[refKey];
    if (!ref) return null;
    var gName = groupOfBranch(ref.branch);
    if (!gName) return null;

    var g = SINSAL_TABLE[gName];
    var found = [];
    var byPillar = {};

    for (var row = 0; row < SINSAL_ROWS.length; row++) {
      var bi = g.column[row];
      var hits = list.filter(function (p) { return p.branch === bi; });
      if (!hits.length) continue;   // 없는 신살은 결과에서 빠진다

      var meta = SINSAL_ROWS[row];
      var entry = {
        name: meta.name,
        branch: B[bi],
        nature: meta.nature,
        pillars: hits.map(function (p) { return p.key; }),
        pillarNames: hits.map(function (p) { return p.name; })
      };
      if (meta.alias) entry.alias = meta.alias;
      found.push(entry);

      hits.forEach(function (p) { byPillar[p.key] = meta.name; });
    }

    return {
      기준: PILLAR_NAMES[refKey],
      기준지지: B[ref.branch],
      group: gName,
      groupChinese: g.chinese,
      list: found,        // 존재하는 신살만
      byPillar: byPillar  // 기둥 → 신살명 (네 기둥 모두 반드시 하나씩 배정됨)
    };
  }

  function analyzeStars(list) {
    var byKey = {};
    list.forEach(function (p) { byKey[p.key] = p; });
    return {
      일지기준: buildSinsal('day', list, byKey),   // 표준 기준
      년지기준: buildSinsal('year', list, byKey)   // 전통 기준 (참고용)
    };
  }

  // ─────────────────────────────────────────────────────────
  // 메인
  // ─────────────────────────────────────────────────────────

  /**
   * 엔진 결과에 붙일 관계 데이터 산출
   * @param {object} sajuResult calculateSaju() 의 반환값
   * @returns {object} relations
   */
  function analyzeRelations(sajuResult) {
    if (!sajuResult || !sajuResult.pillars) {
      throw new Error('[saju-relations] pillars 가 없는 결과입니다.');
    }

    var pillars = sajuResult.pillars;
    var list = pillarList(pillars);
    var dayMaster = pillars.day.stem;

    var branches = analyzeBranches(list);
    var stems = analyzeStems(list);

    // 공망
    var vb = voidBranchesOf(pillars.day.stem, pillars.day.branch);
    var voidInfo = null;
    if (vb) {
      var hits = list.filter(function (p) { return vb.branches.indexOf(p.branch) !== -1; });
      voidInfo = {
        순: vb.sunName,
        branches: vb.branches.map(function (bi) { return B[bi]; }),
        hitPillars: hits.map(function (p) { return p.key; }),
        hitPillarNames: hits.map(function (p) { return p.name; })
      };
    }

    // 십이운성 — 일간 기준
    var stages = { convention: LIFE_STAGE_CONVENTION };
    list.forEach(function (p) { stages[p.key] = lifeStageOf(dayMaster, p.branch); });

    // 요약
    //  · 파·해는 유파 편차가 커서 집계에서 제외한다 (branches 에는 그대로 남음)
    //  · valid:false (가합/미성립) 도 집계에서 제외한다 — 성립하지 않은 합이므로
    var countValid = function (arr) {
      return arr.filter(function (e) { return e.valid !== false; }).length;
    };
    var harmonyCount =
      branches['육합'].length + countValid(branches['삼합']) +
      countValid(branches['방합']) + stems['합'].length;

    return {
      branches: branches,
      stems: stems,
      공망: voidInfo,
      십이운성: stages,
      신살: analyzeStars(list),
      summary: {
        합: harmonyCount,
        충: branches['충'].length + stems['충'].length,
        형: branches['형'].length,
        공망: voidInfo ? voidInfo.hitPillars.length : 0
      },
      _note: [
        '성립 여부만 판정한다. 합의 화(化) 성립, 탐합망충, 길흉, 신강신약은 상위 해석 계층의 몫이다.',
        'valid:false 항목(삼합의 가합, 방합의 미성립)은 왕지가 없어 현재 원국에서 성립하지 않은 조합이다.',
        '  · 원국 해석에 합으로 반영하지 말 것.',
        '  · missing 에 적힌 글자는 대운·세운에서 그 글자가 들어올 때 합이 완성되는지를 보는 예측 참고용으로만 쓸 것.',
        'summary 의 합 개수에는 valid:false 항목과 파·해가 포함되지 않는다.'
      ].join('\n')
    };
  }

  return {
    analyzeRelations: analyzeRelations,
    lifeStageOf: lifeStageOf,
    voidBranchesOf: voidBranchesOf,
    sexagenaryIndex: sexagenaryIndex,
    sinsalOf: sinsalOf,
    groupOfBranch: groupOfBranch,
    SINSAL_ROWS: SINSAL_ROWS,
    SINSAL_TABLE: SINSAL_TABLE,
    TWELVE_STAGES: TWELVE_STAGES,
    LIFE_STAGE_ORIGIN: LIFE_STAGE_ORIGIN,
    LIFE_STAGE_CONVENTION: LIFE_STAGE_CONVENTION,
    SIX_HARMONY: SIX_HARMONY,
    THREE_HARMONY: THREE_HARMONY,
    DIRECTION_HARMONY: DIRECTION_HARMONY,
    BRANCH_CLASH: BRANCH_CLASH,
    TRIPLE_PUNISH: TRIPLE_PUNISH,
    MUTUAL_PUNISH: MUTUAL_PUNISH,
    SELF_PUNISH: SELF_PUNISH,
    BRANCH_DESTRUCTION: BRANCH_DESTRUCTION,
    BRANCH_HARM: BRANCH_HARM,
    STEM_HARMONY: STEM_HARMONY,
    STEM_CLASH: STEM_CLASH
  };
})
;
