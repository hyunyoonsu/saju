/**
 * 해석 스트리밍 — `llmInterpret.js` 의 웹용 짝
 *
 * [왜 llmInterpret.js 를 쓰지 않고 여기서 호출하는가]
 *   `llmInterpret.js` 의 `requestInterpretation()` 은 완성된 텍스트를 한 번에 돌려준다.
 *   웹은 수십 초를 기다리게 할 수 없어 **토큰이 오는 대로 흘려보내야** 하는데,
 *   그러려면 `stream: true` 로 다른 형태의 SDK 호출이 필요하다.
 *   `llmInterpret.js` 는 수정 금지 파일이라 그쪽에 스트리밍을 넣지 않고 여기에 두었다.
 *
 * [그래도 중복은 만들지 않는다]
 *   프롬프트 로드·개인정보 제거·메시지 구성·모델 선택·**재시도 판단·에러 문구**는
 *   전부 `llmInterpret.js` 의 것을 그대로 재사용한다.
 *   여기서 새로 정의하는 것은 "스트리밍으로 받는 방법" 하나뿐이다.
 *
 * ⚠ 외부(OpenAI)로 나가는 곳은 이 파일과 `llmInterpret.js` **두 곳뿐**이다.
 *   더 늘리지 말 것 — 무엇이 어디로 나가는지 두 파일만 보면 알 수 있어야 한다.
 */

import OpenAI from 'openai';

import { legacyInterpret, ensureEnvLoaded } from './legacy';
import type { SajuSummary } from './legacy';

/** llmInterpret.js 와 동일한 모델·타임아웃·재시도 정책을 쓴다 (그쪽이 유일한 출처) */
export const MODEL = legacyInterpret.MODEL;
const MAX_RETRIES = legacyInterpret.MAX_RETRIES;
const TIMEOUT_MS = legacyInterpret.TIMEOUT_MS;

let client: OpenAI | null = null;

function getClient(): OpenAI {
  if (client) return client;

  // Next.js 는 프로젝트 루트의 .env 만 읽는다. 이 프로젝트의 .env 는 상위 폴더에 있으므로
  // 기존 CLI 용 로더로 한 번 더 채워 준다(셸에서 준 값이 우선이라 덮어쓰지 않는다).
  const envFile = ensureEnvLoaded();

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'OPENAI_API_KEY 가 설정돼 있지 않습니다.\n' +
      `  → ${envFile ?? '프로젝트 또는 상위 폴더의 .env'} 에 OPENAI_API_KEY=... 를 넣고\n` +
      '     개발 서버를 다시 시작하세요.'
    );
  }
  // 재시도는 아래에서 직접 관리한다(CLI 와 같은 정책을 쓰려면 SDK 자동 재시도를 꺼야 한다)
  client = new OpenAI({ apiKey, timeout: TIMEOUT_MS, maxRetries: 0 });
  return client;
}

export interface StreamEvents {
  onDelta: (text: string) => void;
  /** 스트림이 정상적으로 끝났을 때 — 전체 텍스트와 사용량 */
  onDone?: (full: string, meta: { model: string; usage: unknown; elapsedMs: number }) => void;
}

/** 한 번의 스트리밍 시도. 첫 조각을 넘기기 전에 실패했는지 알려 준다. */
async function attemptStream(
  messages: { role: 'system' | 'user'; content: string }[],
  model: string,
  events: StreamEvents
): Promise<{ full: string; usage: unknown }> {
  const stream = await getClient().chat.completions.create({
    model,
    messages,
    stream: true,
    stream_options: { include_usage: true }
    // temperature 를 넣지 말 것 — 이 모델은 기본값만 허용한다(llmInterpret.js 주석 참조)
  });

  let full = '';
  let usage: unknown = null;

  for await (const chunk of stream) {
    const delta = chunk.choices?.[0]?.delta?.content;
    if (delta) {
      full += delta;
      events.onDelta(delta);          // ← 이 시점부터는 되돌릴 수 없다
    }
    if (chunk.usage) usage = chunk.usage;
  }

  if (!full.trim()) throw new Error('빈 응답을 받았습니다. 모델·프롬프트를 확인하세요.');
  return { full: full.trim(), usage };
}

/**
 * 축약본 → 해석 텍스트 스트리밍.
 * 개인정보 제거와 프롬프트 구성은 llmInterpret.js 의 함수를 그대로 통과시킨다.
 *
 * [재시도 규칙 — 스트리밍이라서 조건이 하나 더 붙는다]
 *   **첫 조각을 보내기 전에 실패한 경우에만** 다시 시도한다.
 *   이미 글자가 화면에 나간 뒤에 재시도하면 앞부분이 두 번 나와 해석이 뒤섞인다.
 *   중간에 끊기면 받은 만큼을 남기고 에러를 알린다(화면이 부분 텍스트를 유지한다).
 *   재시도 대상 판단(429·5xx·타임아웃만)과 에러 문구는 CLI 것을 그대로 쓴다.
 *
 * @returns 전체 텍스트 (호출부가 파일로 저장할 수 있게)
 */
export async function streamInterpretation(
  summary: SajuSummary,
  events: StreamEvents
): Promise<string> {
  // ① 개인정보 제거 → ② 프롬프트 로드 → ③ 메시지 구성 : 전부 기존 모듈의 함수다
  const stripped = legacyInterpret.stripPersonalFields(summary);
  const systemPrompt = legacyInterpret.loadSystemPrompt();
  const messages = legacyInterpret.buildMessages(stripped, systemPrompt);

  const started = Date.now();
  let lastError: unknown = null;
  let attemptsMade = 0;

  for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt++) {
    attemptsMade = attempt;
    let sentAnything = false;

    try {
      const { full, usage } = await attemptStream(messages, MODEL, {
        onDelta: (t) => { sentAnything = true; events.onDelta(t); },
        onDone: events.onDone
      });

      events.onDone?.(full, { model: MODEL, usage, elapsedMs: Date.now() - started });
      return full;
    } catch (err) {
      lastError = err;

      // 이미 글자를 보냈으면 재시도하지 않는다 — 중복 출력이 더 나쁘다
      const canRetry =
        !sentAnything && attempt <= MAX_RETRIES && legacyInterpret.isRetryable(err);
      if (!canRetry) break;

      await new Promise((r) => setTimeout(r, 1500));   // 429·5xx 를 즉시 다시 때리지 않는다
    }
  }

  throw legacyInterpret.friendlyError(lastError, attemptsMade);
}
