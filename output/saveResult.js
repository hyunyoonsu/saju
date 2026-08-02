/**
 * 결과 저장 — 원본 · 축약본 · 해석본 세 갈래
 *
 * saju.js(대화형)와 index.js(파이프라인) 양쪽이 쓴다.
 * 저장 규칙을 두 곳에 복사하면 한쪽만 고쳐져 파일명이 어긋나므로 여기 하나로 모은다
 * (README "같은 판정을 두 곳에 복사하지 말 것").
 *
 * 파일명은 세 폴더가 동일하다: <이름>_<생년월일시>_<생성타임스탬프>
 *   result_original/<파일명>.json   calculateSaju() 반환값 그대로 (감사·디버깅용)
 *   result/<파일명>.json            toLlmSummary() 축약본 (LLM 에 실제로 먹인 것)
 *   interpretation/<파일명>.md      LLM 해석본
 * 셋을 나란히 놓으면 원본 → 축약 → 해석 중 어디서 어긋났는지 바로 짚을 수 있다.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const RESULT_DIR = path.join(ROOT, 'result');
const ORIGINAL_DIR = path.join(ROOT, 'result_original');
const INTERPRETATION_DIR = path.join(ROOT, 'interpretation');

const p2 = (n) => String(n).padStart(2, '0');

/** 파일명으로 안전한 이름 (경로 탈출·금지문자 차단) */
function sanitizeName(raw) {
  const cleaned = String(raw)
    .replace(/[\\/:*?"<>|]/g, '_')     // Windows 금지문자
    .replace(/[\x00-\x1f]/g, '')       // 제어문자
    .replace(/^\.+$/, '_')             // '.' '..'
    .trim()
    .slice(0, 50);
  return cleaned || 'user';
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

/**
 * 세 폴더가 공유할 기준 파일명을 만든다.
 * 이미 있으면 _2, _3 … 을 붙여 덮어쓰지 않는다.
 */
function buildBaseName(name, input, timeUnknown, now) {
  const t = now || new Date();
  const stamp = `${t.getFullYear()}${p2(t.getMonth() + 1)}${p2(t.getDate())}` +
    `-${p2(t.getHours())}${p2(t.getMinutes())}${p2(t.getSeconds())}`;
  const birth = `${input.calendar === 'lunar' ? 'L' : ''}${input.year}${p2(input.month)}${p2(input.day)}` +
    `-${timeUnknown ? 'NA' : `${p2(input.hour)}${p2(input.minute)}`}`;
  const safe = sanitizeName(name);

  let base = `${safe}_${birth}_${stamp}`;
  let n = 2;
  while (fs.existsSync(path.join(ORIGINAL_DIR, `${base}.json`)) ||
         fs.existsSync(path.join(RESULT_DIR, `${base}.json`)) ||
         fs.existsSync(path.join(INTERPRETATION_DIR, `${base}.md`))) {
    base = `${safe}_${birth}_${stamp}_${n}`;
    n++;
  }
  return base;
}

/**
 * 원본과 축약본을 저장한다. 해석본은 나중에 saveInterpretation(base, …) 으로 붙인다.
 *
 * 축약본은 만들지 않고 인자로 받는다 — LLM 에 보낸 객체와 파일로 남는 객체가
 * 같은 하나여야 "저장된 것이 곧 LLM 입력"이라는 스냅샷 성질이 유지된다.
 *
 * @param {string} [baseName]  파일명을 외부에서 지정할 때 (확장자 없이).
 *   웹(`lib/storage.ts`)은 이름이 아니라 불투명한 id 로 저장한다 —
 *   공유 링크에 실명이 드러나면 안 되고, 동명이인·중복 제출도 구분해야 한다.
 *   주지 않으면 기존대로 `이름_생년월일시_타임스탬프` 를 만든다(CLI 동작 그대로).
 * @returns {{base, fileName, originalPath, summaryPath}}
 */
function saveResult(name, input, result, timeUnknown, birthplace, summary, baseName) {
  ensureDir(ORIGINAL_DIR);
  ensureDir(RESULT_DIR);

  const now = new Date();
  const base = baseName || buildBaseName(name, input, timeUnknown, now);
  const fileName = `${base}.json`;

  // 원본 — result 는 calculateSaju() 반환값 그대로, 손대지 않는다
  const originalPath = path.join(ORIGINAL_DIR, fileName);
  fs.writeFileSync(originalPath, JSON.stringify({
    meta: {
      name: name,
      birthplace: birthplace,
      timeUnknown: timeUnknown,
      generatedAt: now.toISOString(),
      note: timeUnknown
        ? '출생 시각 미상 — 정오(12:00) 가정. 시주 및 시주가 관여하는 지표는 근거 없음.'
        : null
    },
    input,
    result
  }, null, 2), 'utf8');

  // 축약본
  const summaryPath = path.join(RESULT_DIR, fileName);
  fs.writeFileSync(summaryPath, JSON.stringify(summary, null, 2), 'utf8');

  return { base, fileName, originalPath, summaryPath };
}

/**
 * 해석본을 축약본과 같은 파일명으로 저장한다(확장자만 .md).
 * 머리말 주석에 모델·근거 축약본·생성 시각을 박아 둔다 —
 * 해석이 이상할 때 어느 입력·어느 모델에서 나온 것인지 파일만 보고 알 수 있어야 한다.
 */
function saveInterpretation(baseName, text, info) {
  ensureDir(INTERPRETATION_DIR);

  const i = info || {};
  const head = [
    '<!--',
    `  생성: ${new Date().toISOString()}`,
    `  모델: ${i.model || '?'}`,
    `  근거 축약본: result/${baseName}.json`,
    '  프롬프트: prompts/interpret-system.md',
    '  이 파일은 LLM 해석본이다. 계산 결과가 아니므로 근거는 위 축약본을 보라.',
    '-->',
    ''
  ].join('\n');

  const file = path.join(INTERPRETATION_DIR, `${baseName}.md`);
  fs.writeFileSync(file, head + String(text).trim() + '\n', 'utf8');
  return file;
}

module.exports = {
  saveResult,
  saveInterpretation,
  sanitizeName,
  buildBaseName,
  RESULT_DIR,
  ORIGINAL_DIR,
  INTERPRETATION_DIR
};
