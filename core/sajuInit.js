/**
 * 사주 엔진 데이터 초기화 모듈 (Saju Engine Bootstrap)
 *
 * saju-engine.js 는 외부 데이터 2종이 주입된 "이후"에만 calculateSaju() 가 동작한다.
 * 이 모듈은 그 주입만 담당한다 — 계산 로직에는 일절 관여하지 않는다.
 *
 *   1) solar_terms_1900_2100.json  → setSolarTermsData() / loadSolarTermsData()
 *   2) LUNAR_1900_2050.json        → setLunarData()      / loadLunarData()
 *
 * [환경]
 *   · Node      : fs 로 읽어 set*Data() 에 직접 주입
 *   · 브라우저  : 엔진의 load*Data() (fetch 기반) 사용
 *
 * [보장]
 *   · 중복 로드 방지 — 여러 번 import/호출해도 read/fetch 는 딱 한 번만 일어난다.
 *   · fail-fast     — 둘 중 하나라도 실패하면 명확한 메시지와 함께 즉시 reject 한다.
 *
 * [사용법]
 *   Node:
 *     const { init } = require('./sajuInit');
 *     await init();                       // 앱 시작 시 1회
 *   브라우저:
 *     <script src="saju-engine.js"></script>
 *     <script src="sajuInit.js"></script>
 *     await SajuInit.init({ basePath: '/data/' });
 */

(function (root, factory) {
  var IS_NODE = typeof process !== 'undefined'
    && process.versions != null
    && process.versions.node != null;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory(require('./saju-engine.js'), IS_NODE);
  } else {
    root.SajuInit = factory(root.SajuEngine, IS_NODE);
  }
})(typeof self !== 'undefined' ? self : this, function (engine, IS_NODE) {
  'use strict';

  var SOLAR_TERMS_FILE = 'solar_terms_1900_2100.json';
  var LUNAR_FILE = 'LUNAR_1900_2050.json';

  // ── 캐시 (모듈 스코프 — 여러 번 import 돼도 동일 인스턴스를 공유) ──
  var initPromise = null;   // 진행 중이거나 완료된 초기화
  var initialized = false;
  var meta = null;          // { solarTerms: {...}, lunar: {...} }

  function fail(what, source, cause) {
    var reason = cause && cause.message ? cause.message : String(cause);
    var err = new Error(
      '[sajuInit] ' + what + ' 로드 실패 — ' + source + '\n' +
      '  원인: ' + reason + '\n' +
      '  사주 엔진은 이 데이터 없이는 동작할 수 없습니다. 파일 경로/배포 여부를 확인하세요.'
    );
    err.cause = cause;
    return err;
  }

  // ── Node: fs 로 읽어 직접 주입 ──────────────────────────────
  function loadOnNode(opts) {
    var fs = require('fs');
    var path = require('path');
    // JSON 은 core/ 가 아니라 상위 data/ 에 있다 — 이 파일이 옮겨지면 여기도 같이 고쳐야 한다
    var base = opts.basePath || path.join(__dirname, '..', 'data');

    function readJson(file, label) {
      var full = path.isAbsolute(file) ? file : path.join(base, file);
      return fs.promises.readFile(full, 'utf8').then(
        function (text) {
          try {
            return { json: JSON.parse(text), source: full };
          } catch (e) {
            throw fail(label, full, e);
          }
        },
        function (e) { throw fail(label, full, e); }
      );
    }

    return Promise.all([
      readJson(opts.solarTermsFile || SOLAR_TERMS_FILE, '절기 데이터'),
      readJson(opts.lunarFile || LUNAR_FILE, '음력 데이터')
    ]).then(function (res) {
      // 스키마는 그대로 신뢰하고 가공 없이 주입한다.
      engine.setSolarTermsData(res[0].json);
      engine.setLunarData(res[1].json);
      return { solar: res[0], lunar: res[1] };
    });
  }

  // ── 브라우저: 엔진의 fetch 기반 로더 사용 ────────────────────
  function loadOnBrowser(opts) {
    var base = opts.basePath == null ? '' : String(opts.basePath);
    if (base && base.slice(-1) !== '/') base += '/';

    var solarUrl = opts.solarTermsFile || (base + SOLAR_TERMS_FILE);
    var lunarUrl = opts.lunarFile || (base + LUNAR_FILE);

    return Promise.all([
      Promise.resolve()
        .then(function () { return engine.loadSolarTermsData(solarUrl); })
        .then(function (json) { return { json: json, source: solarUrl }; })
        .catch(function (e) { throw fail('절기 데이터', solarUrl, e); }),
      Promise.resolve()
        .then(function () { return engine.loadLunarData(lunarUrl); })
        .then(function (json) { return { json: json, source: lunarUrl }; })
        .catch(function (e) { throw fail('음력 데이터', lunarUrl, e); })
    ]).then(function (res) {
      return { solar: res[0], lunar: res[1] };
    });
  }

  /** 로드된 데이터에서 실제 커버 범위를 뽑아 둔다 (에러 메시지·사전 검증용) */
  function buildMeta(loaded) {
    var solarYears = Object.keys(loaded.solar.json).map(Number).sort(function (a, b) { return a - b; });
    var lunarYears = Object.keys(loaded.lunar.json).map(Number).sort(function (a, b) { return a - b; });

    if (!solarYears.length) throw fail('절기 데이터', loaded.solar.source, new Error('연도 항목이 비어 있습니다.'));
    if (!lunarYears.length) throw fail('음력 데이터', loaded.lunar.source, new Error('연도 항목이 비어 있습니다.'));

    // 음력 마지막 해는 연중 일부 달까지만 있을 수 있다 (예: 2050년은 10월까지).
    var lastYear = lunarYears[lunarYears.length - 1];
    var lastMonths = loaded.lunar.json[String(lastYear)] || [];
    var lastMonth = lastMonths.length ? Number(lastMonths[lastMonths.length - 1].month) : null;

    return {
      solarTerms: {
        source: loaded.solar.source,
        minYear: solarYears[0],
        maxYear: solarYears[solarYears.length - 1],
        years: solarYears.length
      },
      lunar: {
        source: loaded.lunar.source,
        minYear: lunarYears[0],
        maxYear: lastYear,
        lastAvailableMonth: lastMonth,
        years: lunarYears.length
      }
    };
  }

  /**
   * 초기화 — 앱 시작 시 1회 await 한다. 여러 번 호출해도 read/fetch 는 한 번뿐.
   * @param {object} [opts]
   * @param {string} [opts.basePath]        Node: 디렉터리(기본 __dirname) / 브라우저: URL prefix
   * @param {string} [opts.solarTermsFile]  절기 파일명 또는 전체 경로·URL
   * @param {string} [opts.lunarFile]       음력 파일명 또는 전체 경로·URL
   * @returns {Promise<object>} meta (커버 범위 정보)
   */
  function init(opts) {
    if (initPromise) return initPromise;

    var options = opts || {};

    initPromise = Promise.resolve()
      .then(function () {
        if (!engine || typeof engine.setSolarTermsData !== 'function') {
          throw new Error(
            '[sajuInit] SajuEngine 을 찾을 수 없습니다. ' +
            (IS_NODE ? "require('./saju-engine.js') 경로를 확인하세요."
                     : 'sajuInit.js 보다 먼저 saju-engine.js 를 로드해야 합니다.')
          );
        }
        return IS_NODE ? loadOnNode(options) : loadOnBrowser(options);
      })
      .then(function (loaded) {
        meta = buildMeta(loaded);
        initialized = true;
        return meta;
      })
      .catch(function (err) {
        // 실패는 캐싱하지 않는다 — 경로를 고쳐 재시도할 수 있도록.
        initPromise = null;
        initialized = false;
        meta = null;
        throw err;
      });

    return initPromise;
  }

  /** 초기화 완료 여부 (동기) */
  function isInitialized() { return initialized; }

  /** 로드된 데이터의 커버 범위. 초기화 전이면 null */
  function getMeta() { return meta; }

  /** calculateSaju 호출 직전 동기 가드 — 초기화 안 됐으면 즉시 throw */
  function assertInitialized() {
    if (!initialized) {
      throw new Error(
        '[sajuInit] 사주 데이터가 아직 초기화되지 않았습니다. ' +
        'calculateSaju() 호출 전에 init() 을 await 하세요.'
      );
    }
  }

  return {
    init: init,
    isInitialized: isInitialized,
    getMeta: getMeta,
    assertInitialized: assertInitialized,
    engine: engine,
    SOLAR_TERMS_FILE: SOLAR_TERMS_FILE,
    LUNAR_FILE: LUNAR_FILE
  };
});
