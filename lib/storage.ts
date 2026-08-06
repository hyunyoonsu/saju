/**
 * 저장 경로 일원화 — 파일 경로를 조립하는 유일한 곳
 *
 * [왜 여기 하나뿐인가]
 *   나중에 파일 대신 DB 로 바꿀 때 **이 파일만 갈아끼우면 되도록** 격리한다.
 *   API 라우트나 컴포넌트가 직접 path.join 을 하기 시작하면 그 격리가 깨진다.
 *
 * [기존 3-way 교차 참조 규칙 유지]
 *   result_original/{id}.json · result/{id}.json · interpretation/{id}.md
 *   세 파일이 같은 이름을 쓴다 — 원본 → 축약 → 해석 중 어디서 어긋났는지 대조하려면
 *   이름이 같아야 한다(README 규칙).
 *
 * [CLI 와 파일명 규칙이 다른 것은 의도다]
 *   CLI 는 `이름_생년월일시_타임스탬프`, 웹은 불투명한 id 를 쓴다.
 *   웹의 id 는 URL 에 그대로 들어가므로 ① 공유 링크에 실명이 드러나면 안 되고
 *   ② 동명이인·중복 제출을 구분해야 한다. 두 폴더에 두 규칙이 섞여도
 *   서로 덮어쓰지 않는다(둘 다 같은 폴더를 쓰지만 이름이 겹치지 않는다).
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

import { legacySave } from './legacy';
import type { SajuInput, SajuResult, SajuSummary } from './legacy';

/**
 * 폴더 경로는 **쓰는 쪽(output/saveResult.js)이 쓰는 값을 그대로 가져온다.**
 * 여기서 process.cwd() 로 따로 계산하면, 실행 위치가 파일 위치와 다른 환경에서
 * 쓰는 경로와 읽는 경로가 갈라져 "저장은 됐는데 404" 가 난다.
 * 읽기·쓰기가 같은 출처를 보게 해서 그 가능성 자체를 없앤다.
 */
const RESULT_DIR = legacySave.RESULT_DIR;
const ORIGINAL_DIR = legacySave.ORIGINAL_DIR;
const INTERPRETATION_DIR = legacySave.INTERPRETATION_DIR;

/** id 로 허용하는 문자 — 이 값이 파일 경로에 그대로 들어가므로 좁게 잠근다 */
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

const p2 = (n: number) => String(n).padStart(2, '0');

/**
 * `YYYYMMDD-HHmmss_랜덤6자`
 * 시각만으로는 같은 초에 두 명이 제출하면 충돌하므로 랜덤을 붙인다.
 * 랜덤 부분은 추측 방지도 겸한다 — 링크를 아는 사람만 결과를 보게 된다.
 */
export function generateId(now: Date = new Date()): string {
  const stamp =
    `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}` +
    `-${p2(now.getHours())}${p2(now.getMinutes())}${p2(now.getSeconds())}`;
  const rand = crypto.randomBytes(4).toString('base64url').replace(/[-_]/g, '').slice(0, 6);
  return `${stamp}_${rand.padEnd(6, '0')}`;
}

/**
 * id 검증. **경로 조립 전에 반드시 통과시킬 것.**
 * `..`, `/`, `\`, 널바이트가 섞이면 result/ 밖의 파일을 읽거나 덮어쓸 수 있다.
 */
export function isValidId(id: unknown): id is string {
  return typeof id === 'string' && ID_PATTERN.test(id);
}

function assertValidId(id: unknown): string {
  if (!isValidId(id)) throw new Error('잘못된 id 형식입니다.');
  return id;
}

/** 세 폴더의 동일 파일명 경로 */
export function paths(id: string) {
  const safe = assertValidId(id);
  return {
    original: path.join(ORIGINAL_DIR, `${safe}.json`),
    summary: path.join(RESULT_DIR, `${safe}.json`),
    interpretation: path.join(INTERPRETATION_DIR, `${safe}.md`)
  };
}

/**
 * 원본·축약본 저장. **파일을 직접 쓰지 않고 기존 output/saveResult.js 를 부른다** —
 * 저장 JSON 의 구조(meta.generatedAt, 시각 미상 note 등)가 두 곳에 생기면
 * 한쪽만 고쳐졌을 때 웹과 CLI 결과가 어긋난다(README 작업규칙 4번).
 * 파일명만 id 로 주입한다.
 */
export function saveResult(
  id: string,
  args: {
    name: string;
    input: SajuInput;
    result: SajuResult;
    timeUnknown: boolean;
    birthplace: string | null;
    summary: SajuSummary;
  }
) {
  const safe = assertValidId(id);
  const saved = legacySave.saveResult(
    args.name, args.input, args.result, args.timeUnknown,
    args.birthplace, args.summary, safe
  );
  return { id: safe, originalPath: saved.originalPath, summaryPath: saved.summaryPath };
}

/** 축약본 읽기. 없으면 null (호출부가 404 를 내도록) */
export function loadResult(id: string): SajuSummary | null {
  if (!isValidId(id)) return null;
  try {
    return JSON.parse(fs.readFileSync(paths(id).summary, 'utf8')) as SajuSummary;
  } catch {
    return null;
  }
}

/** 감사용 원본 읽기 — 화면에 쓰지 말 것. 디버깅·대조용이다. */
export function loadOriginal(id: string): { meta: any; input: SajuInput; result: SajuResult } | null {
  if (!isValidId(id)) return null;
  try {
    return JSON.parse(fs.readFileSync(paths(id).original, 'utf8'));
  } catch {
    return null;
  }
}

/** 해석본 저장 — 기존 saveInterpretation 을 그대로 쓴다(머리말 주석 형식 유지) */
export function saveInterpretation(id: string, markdown: string, info?: { model?: string }): string {
  const safe = assertValidId(id);
  return legacySave.saveInterpretation(safe, markdown, info);
}

/** 해석본 읽기. 머리말 HTML 주석은 떼고 본문만 돌려준다. */
export function loadInterpretation(id: string): string | null {
  if (!isValidId(id)) return null;
  try {
    const raw = fs.readFileSync(paths(id).interpretation, 'utf8');
    return raw.replace(/^<!--[\s\S]*?-->\s*/, '').trim();
  } catch {
    return null;
  }
}

export function hasInterpretation(id: string): boolean {
  return isValidId(id) && fs.existsSync(paths(id).interpretation);
}

export function hasResult(id: string): boolean {
  return isValidId(id) && fs.existsSync(paths(id).summary);
}

// ─────────────────────────────────────────────────────────
// 목록 (관리자용)
// ─────────────────────────────────────────────────────────

export interface ResultListItem {
  id: string;
  name: string | null;
  birthplace: string | null;
  date: string | null;          // 입력 생년월일
  time: string | null;
  gender: string | null;
  sajuString: string | null;
  timeUnknown: boolean;
  hasInterpretation: boolean;
  savedAt: string;              // 파일 생성 시각 (ISO)
}

/**
 * 저장된 결과 목록. 최신순.
 *
 * 파일명 자체가 시간순이지만(`YYYYMMDD-HHmmss_...`), CLI 가 만든 파일은
 * `이름_생년월일시_타임스탬프` 형식이라 규칙이 다르다. 그래서 정렬은
 * **파일 수정 시각**으로 한다 — 두 규칙이 섞여 있어도 뒤섞이지 않는다.
 */
export function listResults(limit = 500): ResultListItem[] {
  let files: string[];
  try {
    files = fs.readdirSync(RESULT_DIR).filter((f) => f.toLowerCase().endsWith('.json'));
  } catch {
    return [];               // 폴더가 아직 없으면 빈 목록
  }

  const items = files.map((f) => {
    const full = path.join(RESULT_DIR, f);
    const id = f.replace(/\.json$/i, '');
    let mtime = 0;
    try { mtime = fs.statSync(full).mtimeMs; } catch { /* 무시 */ }

    let s: any = null;
    try { s = JSON.parse(fs.readFileSync(full, 'utf8')); } catch { /* 깨진 파일은 건너뛴다 */ }

    return {
      id,
      name: s?.meta?.name ?? null,
      birthplace: s?.meta?.birthplace ?? null,
      date: s?.input?.date ?? null,
      time: s?.input?.time ?? null,
      gender: s?.input?.gender ?? null,
      sajuString: s?.sajuString ?? null,
      timeUnknown: !!s?.meta?.timeUnknown,
      hasInterpretation: fs.existsSync(path.join(INTERPRETATION_DIR, `${id}.md`)),
      savedAt: mtime ? new Date(mtime).toISOString() : '',
      _sort: mtime
    };
  });

  items.sort((a, b) => b._sort - a._sort);
  return items.slice(0, limit).map(({ _sort, ...rest }) => rest);
}

/**
 * 내려받기용 — 축약본만 모은다 (JSON)
 *
 * 해석문은 여기 넣지 않는다. 마크다운 본문이 JSON 문자열 안에 `\n` 으로 들어가면
 * 메모장에서 한 줄로 뭉쳐 읽을 수가 없다. 해석은 `exportInterpretations()` 로
 * 따로 뽑아 txt 로 내려받는다.
 */
export function exportAll(): {
  exportedAt: string;
  count: number;
  results: { id: string; summary: SajuSummary | null }[];
} {
  const list = listResults(10000);
  return {
    exportedAt: new Date().toISOString(),
    count: list.length,
    results: list.map((it) => ({
      id: it.id,
      summary: loadResult(it.id)
    }))
  };
}

/** 내려받기용 한 건 — 해석문 + 그것이 누구 것인지 알 만큼의 정보 */
export interface InterpretationExportItem {
  id: string;
  name: string | null;
  birthplace: string | null;
  date: string | null;
  time: string | null;
  gender: string | null;
  sajuString: string | null;
  timeUnknown: boolean;
  /** 저장된 마크다운 원문. 화면이 렌더하는 것과 **같은 문자열**이다 */
  interpretation: string | null;
}

/** 내려받기용 — 해석문 전체. 항목 분할은 호출부(`lib/interpretSections`)가 한다 */
export function exportInterpretations(): InterpretationExportItem[] {
  return listResults(10000).map((it) => ({
    id: it.id,
    name: it.name,
    birthplace: it.birthplace,
    date: it.date,
    time: it.time,
    gender: it.gender,
    sajuString: it.sajuString,
    timeUnknown: it.timeUnknown,
    interpretation: loadInterpretation(it.id)
  }));
}
