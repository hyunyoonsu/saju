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
 *   프롬프트 로드·개인정보 제거·메시지 구성·모델 선택은 **전부 llmInterpret.js 의 것을
 *   그대로 재사용한다.** 여기서 새로 정의하는 것은 "스트리밍으로 받는 방법" 하나뿐이다.
 *   → 프롬프트를 고치면 CLI 와 웹이 함께 바뀌고, 이름을 떼는 규칙도 한 곳에만 있다.
 *
 * ⚠ 외부(OpenAI)로 나가는 곳은 이 파일과 `llmInterpret.js` **두 곳뿐**이다.
 *   더 늘리지 말 것 — 무엇이 어디로 나가는지 두 파일만 보면 알 수 있어야 한다.
 */

import OpenAI from 'openai';

import { legacyInterpret, ensureEnvLoaded } from './legacy';
import type { SajuSummary } from './legacy';

/** llmInterpret.js 와 동일한 모델을 쓴다 (그쪽 MODEL 상수가 유일한 출처) */
export const MODEL = legacyInterpret.MODEL;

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
  client = new OpenAI({ apiKey, timeout: 180000, maxRetries: 0 });
  return client;
}

export interface StreamEvents {
  onDelta: (text: string) => void;
  /** 스트림이 정상적으로 끝났을 때 — 전체 텍스트와 사용량 */
  onDone?: (full: string, meta: { model: string; usage: unknown; elapsedMs: number }) => void;
}

/**
 * 축약본 → 해석 텍스트 스트리밍.
 * 개인정보 제거와 프롬프트 구성은 llmInterpret.js 의 함수를 그대로 통과시킨다.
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
  const messages = (legacyInterpret as any).buildMessages(stripped, systemPrompt) as
    { role: 'system' | 'user'; content: string }[];

  const started = Date.now();
  let full = '';
  let usage: unknown = null;

  const stream = await getClient().chat.completions.create({
    model: MODEL,
    messages,
    stream: true,
    stream_options: { include_usage: true }
    // temperature 를 넣지 말 것 — 이 모델은 기본값만 허용한다(llmInterpret.js 주석 참조)
  });

  for await (const chunk of stream) {
    const delta = chunk.choices?.[0]?.delta?.content;
    if (delta) {
      full += delta;
      events.onDelta(delta);
    }
    if (chunk.usage) usage = chunk.usage;
  }

  if (!full.trim()) throw new Error('빈 응답을 받았습니다. 모델·프롬프트를 확인하세요.');

  events.onDone?.(full.trim(), { model: MODEL, usage, elapsedMs: Date.now() - started });
  return full.trim();
}
