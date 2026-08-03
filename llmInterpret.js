/**
 * GPT 해석 레이어 — 축약본(result/) + 시스템 프롬프트 → OpenAI API → 해석 텍스트
 *
 * 설계 원칙(README): 엔진은 규칙으로 확정되는 값만 계산하고, 해석은 상위 계층이 한다.
 * 이 파일이 그 상위 계층이며, 여기서 사주를 "계산"하지 않는다.
 * 하는 일은 셋뿐이다 — ① 프롬프트 로드 ② 축약본을 붙여 API 호출 ③ 텍스트 반환.
 *
 * [프롬프트를 코드에 박지 않는다]
 *   해석 지침은 전부 prompts/interpret-system.md 에 있다. 이 파일은 그것을 읽어
 *   system 메시지로 넣고, user 메시지에는 축약본 JSON 만 담는다.
 *   톤·구성·금지사항을 바꾸려면 .md 만 고치면 되고 코드는 건드릴 필요가 없다.
 *
 * [개인정보]
 *   축약본을 그대로 보내지 않고 meta.name 을 떼고 보낸다(stripPersonalFields).
 *   프롬프트가 이름을 쓰지 않을 뿐 아니라 "JSON에 없는 정보를 지어내지 마라"로
 *   이름 뜻풀이를 금지하고 있어, 빼도 해석 결과가 달라지지 않는다.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const OpenAI = require('openai');
const { requireEnv } = require('./loadEnv.js');

// ─────────────────────────────────────────────────────────
// 설정
// ─────────────────────────────────────────────────────────

/**
 * 사용할 모델. 바꾸려면 이 한 줄만 고치면 된다(또는 OPENAI_MODEL 환경변수).
 *
 * ⚠ 이 모델은 temperature 를 지원하지 않는다 — 기본값(1) 외의 값을 보내면
 *   400 Unsupported value 로 실패한다. 그래서 아래 호출에 temperature 를 넣지 않았다.
 *   모델을 바꿀 때 이 제약이 같이 바뀔 수 있으니 확인할 것.
 */
const MODEL = process.env.OPENAI_MODEL || 'gpt-5.6-terra';

const TIMEOUT_MS = Number(process.env.OPENAI_TIMEOUT_MS || 180000);  // 추론 모델은 느릴 수 있다
const MAX_RETRIES = 1;                                               // 재시도 1회 (요구사항)

const ROOT = __dirname;
const PROMPT_PATH = path.join(ROOT, 'prompts', 'interpret-system.md');

// ─────────────────────────────────────────────────────────
// 입력 준비
// ─────────────────────────────────────────────────────────

function loadSystemPrompt(promptPath) {
  const p = promptPath || PROMPT_PATH;
  let text;
  try {
    text = fs.readFileSync(p, 'utf8');
  } catch (e) {
    throw new Error(
      `시스템 프롬프트를 읽을 수 없습니다: ${path.relative(ROOT, p).replace(/\\/g, '/')}\n` +
      '  → prompts/interpret-system.md 가 있는지 확인하세요. (' + e.code + ')'
    );
  }
  if (!text.trim()) throw new Error('시스템 프롬프트가 비어 있습니다: prompts/interpret-system.md');
  return text.trim();
}

/** 객체면 그대로, 문자열이면 파일 경로로 읽는다 */
function resolveSummary(summaryJson) {
  let summary = summaryJson;

  if (typeof summaryJson === 'string') {
    const file = path.resolve(summaryJson);
    let raw;
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch (e) {
      throw new Error(`축약본 파일을 읽을 수 없습니다: ${summaryJson} (${e.code})`);
    }
    try {
      summary = JSON.parse(raw);
    } catch (e) {
      throw new Error(`축약본 JSON 을 해석할 수 없습니다 (${path.basename(file)}): ${e.message}`);
    }
  }

  if (!summary || typeof summary !== 'object') {
    throw new Error('[interpretSaju] 축약본 객체 또는 파일 경로를 넘겨 주세요.');
  }
  // result_original/ 의 원본을 잘못 넘기는 실수가 잦다 — 통째로 보내면 토큰만 몇 배 든다
  if (summary.result && summary.input && summary.meta) {
    throw new Error(
      '이 데이터는 result_original/ 의 원본입니다.\n' +
      '  → 해석에는 result/ 의 축약본(toLlmSummary 결과)을 넣으세요.'
    );
  }
  if (!summary.pillars) {
    throw new Error('[interpretSaju] 축약본이 아닙니다 — pillars 가 없습니다.');
  }
  return summary;
}

/**
 * 외부로 나가기 전에 식별 정보를 뗀다.
 * 이름은 해석에 쓰이지 않으므로(프롬프트가 참조하지 않는다) 빼도 결과가 같다.
 * timeUnknown 은 프롬프트가 직접 참조하므로 반드시 남긴다.
 */
function stripPersonalFields(summary) {
  if (!summary.meta) return summary;
  const meta = Object.assign({}, summary.meta);
  delete meta.name;
  return Object.assign({}, summary, { meta: meta });
}

function buildMessages(summary, systemPrompt) {
  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: JSON.stringify(summary, null, 2) }
  ];
}

// ─────────────────────────────────────────────────────────
// 호출
// ─────────────────────────────────────────────────────────

let cachedClient = null;

function getClient() {
  if (cachedClient) return cachedClient;
  cachedClient = new OpenAI({
    apiKey: requireEnv('OPENAI_API_KEY'),
    timeout: TIMEOUT_MS,
    maxRetries: 0        // 재시도는 아래에서 직접 관리한다 (요구사항: 1회)
  });
  return cachedClient;
}

/**
 * 다시 걸어 볼 가치가 있는 실패인지.
 * 400(잘못된 요청)·401(키 문제)·404(모델명 오타)는 재시도해도 같은 답이 온다 —
 * 괜히 두 번 기다리게 만들지 말고 즉시 알려주는 편이 낫다.
 */
function isRetryable(err) {
  if (!err) return false;
  const status = err.status || err.statusCode;
  if (status === 408 || status === 409 || status === 429) return true;
  if (status >= 500) return true;
  if (!status) return true;   // 네트워크 끊김·타임아웃은 status 가 없다
  return false;
}

/** SDK 에러를 사람이 읽고 조치할 수 있는 문구로 바꾼다 */
function friendlyError(err, attempts) {
  const status = err && (err.status || err.statusCode);
  const detail = (err && err.message ? err.message : String(err)).slice(0, 300);
  const tried = attempts > 1 ? ` (${attempts}회 시도)` : '';

  if (status === 401) {
    return new Error(
      `OpenAI 인증에 실패했습니다${tried}.\n` +
      '  → .env 의 OPENAI_API_KEY 가 올바른지, 만료되지 않았는지 확인하세요.'
    );
  }
  if (status === 404) {
    return new Error(
      `모델 '${MODEL}' 을 찾을 수 없습니다${tried}.\n` +
      '  → llmInterpret.js 의 MODEL 상수 또는 OPENAI_MODEL 환경변수를 확인하세요.'
    );
  }
  if (status === 429) {
    return new Error(
      `OpenAI 요청 한도에 걸렸습니다${tried}.\n` +
      '  → 사용량·결제 한도를 확인하고 잠시 후 다시 시도하세요.\n' +
      `  원문: ${detail}`
    );
  }
  if (status === 400) {
    return new Error(
      `OpenAI 가 요청을 거부했습니다${tried}.\n` +
      '  → 모델이 지원하지 않는 파라미터일 수 있습니다(이 모델은 temperature 를 받지 않습니다).\n' +
      `  원문: ${detail}`
    );
  }
  if (!status) {
    return new Error(
      `OpenAI 호출이 실패했습니다${tried} — 네트워크 또는 타임아웃(${TIMEOUT_MS / 1000}초).\n` +
      '  → 인터넷 연결을 확인하거나 OPENAI_TIMEOUT_MS 를 늘리세요.\n' +
      `  원문: ${detail}`
    );
  }
  return new Error(`OpenAI 호출 실패 (HTTP ${status})${tried}: ${detail}`);
}

/**
 * 해석 1회 실행 — 사용량·소요 시간까지 함께 돌려준다.
 * @returns {Promise<{text, model, usage, elapsedMs, attempts}>}
 */
async function requestInterpretation(summaryJson, opts) {
  const o = opts || {};
  const summary = stripPersonalFields(resolveSummary(summaryJson));
  const messages = buildMessages(summary, o.systemPrompt || loadSystemPrompt(o.promptPath));
  const model = o.model || MODEL;
  const client = getClient();

  const started = Date.now();
  let lastError = null;
  let attemptsMade = 0;      // 실제로 걸어 본 횟수 — 에러 문구가 사실과 달라지지 않게 센다

  for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt++) {
    attemptsMade = attempt;
    try {
      const res = await client.chat.completions.create({
        model: model,
        messages: messages
        // temperature 를 넣지 말 것 — 이 모델은 기본값만 허용한다(위 MODEL 주석 참조)
      });

      const choice = res.choices && res.choices[0];
      const text = choice && choice.message ? (choice.message.content || '').trim() : '';
      if (!text) {
        throw new Error(`빈 응답을 받았습니다 (finish_reason: ${choice ? choice.finish_reason : '?'}).`);
      }

      return {
        text: text,
        model: res.model || model,
        usage: res.usage || null,
        finishReason: choice.finish_reason || null,
        elapsedMs: Date.now() - started,
        attempts: attempt
      };
    } catch (err) {
      lastError = err;
      const willRetry = attempt <= MAX_RETRIES && isRetryable(err);
      if (!willRetry) break;
      // 재시도 전 짧게 쉰다 — 429·5xx 를 즉시 다시 때리면 같은 벽에 부딪힌다
      await new Promise((r) => setTimeout(r, 1500));
    }
  }

  throw friendlyError(lastError, attemptsMade);
}

/**
 * 요구된 공개 시그니처 — 축약본(객체 또는 파일 경로) → 해석 텍스트(string).
 *
 * @param {object|string} summaryJson  toLlmSummary() 축약본 객체, 또는 result/*.json 경로
 * @returns {Promise<string>} 해석 텍스트
 * @throws {Error} 재시도 후에도 실패하면 조치 방법이 담긴 에러
 */
async function interpretSaju(summaryJson) {
  const out = await requestInterpretation(summaryJson);
  return out.text;
}

module.exports = {
  interpretSaju,
  requestInterpretation,
  loadSystemPrompt,
  stripPersonalFields,
  resolveSummary,
  buildMessages,
  MODEL,
  PROMPT_PATH,

  // 웹의 스트리밍 경로(lib/interpretStream.ts)가 그대로 재사용한다.
  // 스트리밍은 SDK 호출 형태가 달라 이 파일에 넣지 못했지만, **재시도 판단과
  // 에러 문구는 두 벌이 되면 안 된다** — 실제로 한동안 웹에만 재시도가 없어서
  // OpenAI 가 붐빌 때(429) 웹은 즉시 실패하고 CLI 는 성공하는 차이가 있었다.
  isRetryable,
  friendlyError,
  MAX_RETRIES,
  TIMEOUT_MS
};
