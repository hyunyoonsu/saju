/**
 * 웹 ↔ 기존 백엔드 어댑터
 *
 * [이 파일이 하지 않는 것]
 *   계산·해석·축약 로직을 **다시 구현하지 않는다.** 전부 기존 모듈을 부른다
 *   (README 작업규칙 4번: 같은 판정을 두 곳에 복사하지 말 것).
 *   여기서 하는 일은 ① 폼 입력 검증 ② 엔진 입력 형태로 변환 ③ 기존 함수 호출뿐이다.
 *
 * [초기화]
 *   절기·음력 JSON 은 요청마다 다시 읽지 않는다. 모듈 스코프에서 promise 를 캐싱해
 *   프로세스당 1회만 로드한다(기존 sajuInit 도 내부적으로 promise 캐싱을 한다).
 */

import path from 'node:path';

import { legacySaju, legacySummary, PROJECT_ROOT } from './legacy';
import type { SajuInput, SajuResult, SajuSummary } from './legacy';
import { getLongitude, DEFAULT_CITY } from './cities';

// ─────────────────────────────────────────────────────────
// 초기화 (프로세스당 1회)
// ─────────────────────────────────────────────────────────

let initPromise: Promise<any> | null = null;

export function ensureInitialized(): Promise<any> {
  if (!initPromise) {
    // basePath 를 명시한다 — 기본값은 core/ 기준 상대경로라, 실행 위치가 달라지면
    // 데이터를 못 찾을 수 있다. 절대경로를 주면 그 위험이 없다.
    initPromise = legacySaju.init({ basePath: path.join(PROJECT_ROOT, 'data') })
      .catch((err: Error) => {
        initPromise = null;          // 실패는 캐싱하지 않는다 (다음 요청에서 재시도)
        throw err;
      });
  }
  return initPromise;
}

// ─────────────────────────────────────────────────────────
// 폼 입력
// ─────────────────────────────────────────────────────────

export interface WebFormInput {
  name?: string;
  calendar?: 'solar' | 'lunar';
  year?: number | string;
  month?: number | string;
  day?: number | string;
  isLeapMonth?: boolean;
  hour?: number | string | null;
  minute?: number | string | null;
  timeUnknown?: boolean;
  gender?: 'M' | 'F';
  birthplace?: string;
  /** 고급 옵션 — 주지 않으면 엔진 기본값 */
  dayBoundary?: 'midnight' | 'zi';
  useTrueSolarTime?: boolean;
  useEquationOfTime?: boolean;
}

export interface FieldError {
  field: string;
  message: string;
}

export class ValidationError extends Error {
  errors: FieldError[];
  constructor(errors: FieldError[]) {
    super(errors.map((e) => `${e.field}: ${e.message}`).join(', '));
    this.name = 'ValidationError';
    this.errors = errors;
  }
}

const asInt = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) ? n : null;
};

/**
 * 폼 입력 검증. 연도 범위는 **엔진이 실제로 로드한 데이터 범위**를 물어서 쓴다 —
 * 숫자를 코드에 박으면 데이터 파일을 갈았을 때 어긋난다.
 */
export function validateForm(body: WebFormInput): {
  input: SajuInput;
  name: string;
  birthplace: string;
  timeUnknown: boolean;
} {
  const errors: FieldError[] = [];
  const meta = legacySaju.getMeta();

  const calendar = body.calendar === 'lunar' ? 'lunar' : 'solar';
  const isLunar = calendar === 'lunar';

  // 이름 — 표시·파일 메타용. 없으면 빈 문자열로 두고 막지 않는다(해석에 쓰이지 않는다).
  const name = String(body.name ?? '').trim().slice(0, 50);

  // 연·월·일
  const year = asInt(body.year);
  const month = asInt(body.month);
  const day = asInt(body.day);

  const minYear = isLunar ? meta.lunar.minYear : meta.solarTerms.minYear;
  const maxYear = isLunar ? meta.lunar.maxYear : meta.solarTerms.maxYear;

  if (year === null) errors.push({ field: 'year', message: '연도를 입력해 주세요.' });
  else if (year < minYear || year > maxYear) {
    errors.push({
      field: 'year',
      message: `${isLunar ? '음력' : '양력'} 지원 범위는 ${minYear}~${maxYear} 입니다. (입력: ${year})`
    });
  }

  if (month === null) errors.push({ field: 'month', message: '월을 입력해 주세요.' });
  else if (month < 1 || month > 12) errors.push({ field: 'month', message: `월은 1~12 입니다. (입력: ${month})` });

  if (day === null) errors.push({ field: 'day', message: '일을 입력해 주세요.' });
  else if (day < 1 || day > 31) errors.push({ field: 'day', message: `일은 1~31 입니다. (입력: ${day})` });

  // 양력은 달마다 실제 일수가 다르다. 음력은 달 길이가 테이블에 있으므로 엔진이 판정한다.
  if (!isLunar && year !== null && month !== null && day !== null &&
      month >= 1 && month <= 12 && day >= 1) {
    const lastDay = new Date(year, month, 0).getDate();
    if (day > lastDay) {
      errors.push({ field: 'day', message: `${year}년 ${month}월은 ${lastDay}일까지입니다. (입력: ${day})` });
    }
  }

  // 시각
  const timeUnknown = !!body.timeUnknown;
  let hour: number | null = null;
  let minute: number | null = null;
  if (!timeUnknown) {
    hour = asInt(body.hour);
    minute = asInt(body.minute) ?? 0;
    if (hour === null) errors.push({ field: 'hour', message: "시각을 입력하거나 '시간 모름'을 선택해 주세요." });
    else if (hour < 0 || hour > 23) errors.push({ field: 'hour', message: `시는 0~23 입니다. (입력: ${hour})` });
    if (minute < 0 || minute > 59) errors.push({ field: 'minute', message: `분은 0~59 입니다. (입력: ${minute})` });
  }

  // 성별 — 대운 방향을 정하므로 필수다. 기본값을 두면 조용히 틀린 대운이 나온다.
  const gender = body.gender === 'F' ? 'F' : body.gender === 'M' ? 'M' : null;
  if (!gender) errors.push({ field: 'gender', message: '성별을 선택해 주세요. (대운 방향을 정합니다)' });

  // 출생지 → 경도
  const birthplace = String(body.birthplace ?? DEFAULT_CITY).trim() || DEFAULT_CITY;
  const longitude = getLongitude(birthplace);
  if (longitude === null) {
    errors.push({ field: 'birthplace', message: `'${birthplace}' 는 목록에 없는 출생지입니다.` });
  }

  if (errors.length) throw new ValidationError(errors);

  const input: SajuInput = {
    calendar,
    year: year!,
    month: month!,
    day: day!,
    isLeapMonth: isLunar ? !!body.isLeapMonth : false,
    // 시각 미상 처리: 엔진에는 "시주를 건너뛰는" 옵션이 없다. 시각을 주지 않으면
    // 12시(오시)로 채우는 것이 문서화된 동작이고, CLI(saju.js)도 12:00 을 넣고
    // meta.timeUnknown 으로 "근거 없음"을 표시한다. 웹도 **같은 규약**을 쓴다 —
    // 여기서 0시 같은 다른 값을 넣으면 웹과 CLI 결과가 어긋난다.
    hour: timeUnknown ? 12 : hour!,
    minute: timeUnknown ? 0 : minute!,
    gender: gender!,
    longitude: longitude!
  };

  // 고급 옵션은 준 것만 넘긴다 — 안 주면 엔진 기본값이 그대로 적용된다.
  if (body.dayBoundary === 'zi' || body.dayBoundary === 'midnight') input.dayBoundary = body.dayBoundary;
  if (typeof body.useTrueSolarTime === 'boolean') input.useTrueSolarTime = body.useTrueSolarTime;
  if (typeof body.useEquationOfTime === 'boolean') input.useEquationOfTime = body.useEquationOfTime;

  return { input, name, birthplace, timeUnknown };
}

// ─────────────────────────────────────────────────────────
// 계산
// ─────────────────────────────────────────────────────────

export interface WebCalcResult {
  result: SajuResult;
  summary: SajuSummary;
  input: SajuInput;
  name: string;
  birthplace: string;
  timeUnknown: boolean;
}

/**
 * 폼 입력 → 기존 calculateSaju() → 기존 toLlmSummary() → 전체본·축약본 함께 반환.
 *
 * 음력 윤달 존재 여부처럼 데이터 테이블을 봐야 아는 검증은 엔진의 에러 메시지를
 * 그대로 쓴다(예: "1991년 윤5월이 존재하지 않습니다"). 음력 테이블을 여기서 다시
 * 들여다보면 판정이 두 벌이 된다.
 */
export async function calculateSajuForWeb(body: WebFormInput): Promise<WebCalcResult> {
  await ensureInitialized();

  const { input, name, birthplace, timeUnknown } = validateForm(body);

  const result = legacySaju.calculateSaju(input);
  if (result.error) {
    // 엔진이 낸 사용자용 메시지 — 어느 필드 문제인지만 골라 붙인다
    const field = /음력|윤달|윤\d/.test(result.error)
      ? (/윤/.test(result.error) ? 'isLeapMonth' : 'year')
      : 'year';
    throw new ValidationError([{ field, message: result.error }]);
  }

  const summary = legacySummary.toLlmSummary(result, { name, birthplace, timeUnknown });

  return { result, summary, input, name, birthplace, timeUnknown };
}
