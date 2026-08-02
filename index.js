/**
 * 사주 모듈 진입점 (Entry Point)
 *
 * 이 폴더를 쓰는 쪽은 saju-engine.js 를 직접 require 하지 말고 여기만 쓰면 된다.
 * calculateSaju() 는 init() 이 끝나기 전에 호출되면 즉시 throw 하므로,
 * "데이터 없이 계산이 돌아가는" 상태가 생기지 않는다.
 *
 * [서버 시작 코드에서]
 *   const saju = require('./saju_20260730');
 *
 *   async function main() {
 *     await saju.init();              // ← 여기서 반드시 await. 실패하면 서버가 뜨지 않는다(fail-fast).
 *     app.listen(3000);
 *   }
 *   main().catch((err) => { console.error(err.message); process.exit(1); });
 *
 * [라우트에서 — 계산만]
 *   const result = saju.calculateSaju({ calendar: 'solar', year: 1990, month: 6, day: 15, hour: 12 });
 *   if (result.error) return res.status(400).json({ message: result.error });
 *   res.json(result);
 *
 * [라우트에서 — 계산 + 저장 + GPT 해석까지]
 *   const out = await saju.calculateAndInterpret(input, { name, birthplace, timeUnknown });
 *   if (out.error) return res.status(400).json({ message: out.error });
 *   res.json({ result: out.result, summary: out.summary, interpretation: out.interpretation });
 *   // 해석이 실패해도 out.result 는 항상 들어 있다. out.interpretationError 로 사유를 본다.
 */

const sajuInit = require('./core/sajuInit.js');
const sajuApi = require('./core/sajuApi.js');
const engine = require('./core/saju-engine.js');
const { toLlmSummary } = require('./output/toLlmSummary.js');
const { saveResult, saveInterpretation } = require('./output/saveResult.js');
const { requestInterpretation } = require('./llmInterpret.js');

/**
 * 서버/앱 시작 시 1회 호출해 await 한다. 여러 번 호출해도 파일은 한 번만 읽는다.
 * 실패 시 reject → 상위에서 process.exit 로 조기 종료(fail-fast)시킬 것.
 */
async function init(opts) {
  const meta = await sajuInit.init(opts);
  // 상태 메시지는 stderr 로 — stdout 은 --json 출력용으로 비워 둔다
  console.error(
    `[saju] 데이터 초기화 완료 — 절기 ${meta.solarTerms.minYear}~${meta.solarTerms.maxYear}, ` +
    `음력 ${meta.lunar.minYear}~${meta.lunar.maxYear}` +
    (meta.lunar.lastAvailableMonth != null ? `(${meta.lunar.maxYear}년은 ${meta.lunar.lastAvailableMonth}월까지)` : '')
  );
  return meta;
}

/**
 * 계산 → 저장 → GPT 해석까지 한 번에. API 엔드포인트에서 쓰라고 만든 것이다.
 *
 * **해석이 실패해도 계산 결과는 항상 돌려준다.** OpenAI 가 죽었다는 이유로
 * 이미 정확히 계산된 사주를 못 보게 되면 안 되기 때문에, 해석 호출만 try 로 감싸고
 * 실패 사유는 interpretationError 에 담아 보낸다(throw 하지 않는다).
 *
 * 저장과 해석은 분리돼 있다 — 축약본은 해석보다 **먼저** 파일로 남는다.
 * 그래야 해석이 이상할 때 "무엇을 먹였는지"가 증거로 남고, 재계산 없이 다시 돌릴 수 있다.
 *
 * @param {object} input  calculateSaju() 입력 (calendar, year, month, day, hour, minute, gender, longitude …)
 * @param {object} [meta] { name, birthplace, timeUnknown, save = true, interpret = true }
 * @returns {Promise<{error?, result, summary, interpretation, interpretationError, files, usage}>}
 */
async function calculateAndInterpret(input, meta) {
  const m = meta || {};
  const timeUnknown = !!m.timeUnknown;
  const doSave = m.save !== false;
  const doInterpret = m.interpret !== false;

  // ── 1. 계산 ──
  const result = sajuApi.calculateSaju(input);
  if (result.error) return { error: result.error, result: null };

  // ── 2. 축약 (한 번만 만들어 저장과 해석이 같은 객체를 쓴다) ──
  const summary = toLlmSummary(result, {
    name: m.name || null,
    birthplace: m.birthplace || null,
    timeUnknown: timeUnknown
  });

  // ── 3. 저장 (해석보다 먼저) ──
  let files = null;
  if (doSave) {
    files = saveResult(m.name || 'user', input, result, timeUnknown, m.birthplace || null, summary);
  }

  const out = {
    result: result,
    summary: summary,
    interpretation: null,
    interpretationError: null,
    files: files,
    usage: null
  };
  if (!doInterpret) return out;

  // ── 4. 해석 — 여기서 실패해도 위 결과는 그대로 반환한다 ──
  try {
    const res = await requestInterpretation(summary);
    out.interpretation = res.text;
    out.usage = res.usage;
    out.model = res.model;
    out.elapsedMs = res.elapsedMs;
    if (files) {
      out.files = Object.assign({}, files, {
        interpretationPath: saveInterpretation(files.base, res.text, { model: res.model })
      });
    }
  } catch (err) {
    out.interpretationError = err.message;
  }
  return out;
}

module.exports = {
  init,
  isInitialized: sajuInit.isInitialized,
  getMeta: sajuInit.getMeta,
  calculateSaju: sajuApi.calculateSaju,   // 초기화 가드 + 에러 메시지 정제가 붙은 버전
  calculateAndInterpret,                  // 계산 + 저장 + GPT 해석 (해석 실패해도 계산은 반환)
  engine                                  // 원본 엔진 (상수·유틸 직접 접근용)
};
