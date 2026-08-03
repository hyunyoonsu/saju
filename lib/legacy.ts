/**
 * 기존 CommonJS 백엔드를 Next.js 서버 코드에서 불러오는 유일한 통로
 *
 * [왜 그냥 import 하지 않는가 — 중요]
 *   기존 모듈들은 자기 위치를 `__dirname` 으로 잡는다.
 *     core/sajuInit.js   → path.join(__dirname, '..', 'data')
 *     output/saveResult.js → path.join(__dirname, '..')  로 result/ 등 3폴더
 *     llmInterpret.js    → path.join(__dirname, 'prompts', 'interpret-system.md')
 *   이 파일들을 webpack 번들에 넣으면 `__dirname` 이 번들 출력 위치(.next/server/...)로
 *   바뀌어 **데이터·프롬프트 파일을 못 찾는다.** 그렇다고 그 파일들을 고치는 것은
 *   수정 금지 대상이라 불가하다.
 *
 *   그래서 `createRequire` 로 런타임에 Node 가 직접 require 하게 한다.
 *   번들러가 손대지 않으므로 `__dirname` 이 실제 파일 위치를 가리키고,
 *   기존 코드가 CLI 에서와 **한 글자도 다르지 않게** 동작한다.
 *
 * [규칙] 웹 레이어에서 기존 백엔드를 부를 때는 반드시 이 파일을 거칠 것.
 *   여기 말고 다른 곳에서 createRequire 를 쓰면, 번들 문제가 다시 생겼을 때
 *   고쳐야 할 곳이 흩어진다.
 */

import { createRequire } from 'node:module';
import path from 'node:path';

// 프로젝트 루트(= saju_20260730). next dev/build 는 이 폴더에서 실행된다.
export const PROJECT_ROOT = process.cwd();

// createRequire 의 기준점을 루트 안의 가상 파일로 잡아, './index.js' 같은 경로가
// 루트 기준으로 풀리게 한다.
const requireLegacy = createRequire(path.join(PROJECT_ROOT, 'lib', '_legacy_anchor.js'));

/** 기존 모듈은 타입 선언이 없으므로 필요한 부분만 좁게 선언해 둔다 */

export interface SajuInput {
  calendar: 'solar' | 'lunar';
  year: number;
  month: number;
  day: number;
  isLeapMonth?: boolean;
  hour?: number;
  minute?: number;
  gender: 'M' | 'F';
  longitude?: number;
  dayBoundary?: 'midnight' | 'zi';
  useTrueSolarTime?: boolean;
  useEquationOfTime?: boolean;
  timeUnknown?: boolean;
}

/** calculateSaju() 반환값 — 화면에서 쓰지 않는 감사용 필드가 많아 느슨하게 둔다 */
export type SajuResult = Record<string, any> & { error?: string };

/**
 * toLlmSummary() 축약본 — 화면과 LLM 이 공유하는 유일한 근거.
 * 실제 구조는 `lib/sajuSummary.ts` 에 정의돼 있다. 여기서 다시 내보내
 * 기존 `import { SajuSummary } from './legacy'` 들이 그대로 동작하게 한다.
 */
import type { SajuSummary } from './sajuSummary';
export type { SajuSummary };

interface LegacyIndex {
  init(opts?: { basePath?: string }): Promise<any>;
  isInitialized(): boolean;
  getMeta(): any;
  calculateSaju(input: SajuInput): SajuResult;
  engine: any;
}

interface LegacySaveResult {
  saveResult(
    name: string, input: SajuInput, result: SajuResult,
    timeUnknown: boolean, birthplace: string | null, summary: SajuSummary,
    baseName?: string
  ): { base: string; fileName: string; originalPath: string; summaryPath: string };
  saveInterpretation(baseName: string, text: string, info?: { model?: string }): string;
  RESULT_DIR: string;
  ORIGINAL_DIR: string;
  INTERPRETATION_DIR: string;
}

interface LegacyLlmInterpret {
  interpretSaju(summary: SajuSummary | string): Promise<string>;
  requestInterpretation(
    summary: SajuSummary | string,
    opts?: { model?: string }
  ): Promise<{ text: string; model: string; usage: any; finishReason: string | null; elapsedMs: number; attempts: number }>;
  loadSystemPrompt(): string;
  stripPersonalFields(summary: SajuSummary): SajuSummary;
  buildMessages(
    summary: SajuSummary,
    systemPrompt?: string
  ): { role: 'system' | 'user'; content: string }[];
  MODEL: string;

  // 웹의 스트리밍 경로가 재사용한다 — 재시도 정책과 에러 문구를 두 벌 두지 않기 위해
  isRetryable(err: unknown): boolean;
  friendlyError(err: unknown, attempts: number): Error;
  MAX_RETRIES: number;
  TIMEOUT_MS: number;
}

/**
 * .env 로더 — Next.js 는 **프로젝트 루트의 .env 만** 읽는다.
 * 이 프로젝트의 .env 는 상위 폴더(c:\SAZU\.env)에 있어서 Next.js 가 못 찾는다.
 * 기존 CLI 용 loadEnv.js 가 이미 위로 올라가며 찾는 일을 하므로 그것을 그대로 재사용한다
 * (같은 일을 하는 로더를 두 벌 만들지 않는다).
 */
export const legacyEnv = requireLegacy('../loadEnv.js') as {
  loadEnv(startDir?: string): string | null;
  requireEnv(key: string): string;
};

/** 서버 코드에서 process.env 를 읽기 전에 한 번 부른다. 여러 번 불러도 파일은 한 번만 읽는다. */
export function ensureEnvLoaded(): string | null {
  return legacyEnv.loadEnv(PROJECT_ROOT);
}

export const legacySaju = requireLegacy('../index.js') as LegacyIndex;
export const legacySave = requireLegacy('../output/saveResult.js') as LegacySaveResult;
export const legacySummary = requireLegacy('../output/toLlmSummary.js') as {
  toLlmSummary(full: SajuResult, meta: any): SajuSummary;
};
export const legacyInterpret = requireLegacy('../llmInterpret.js') as LegacyLlmInterpret;
