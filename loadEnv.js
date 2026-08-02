/**
 * .env 로더 — 의존성 없이 (dotenv 를 쓰지 않는다)
 *
 * 이 프로젝트의 .env 는 saju_20260730 이 아니라 **상위 폴더(c:\SAZU)** 에 있다.
 * 그래서 현재 폴더부터 위로 올라가며 처음 만나는 .env 를 읽는다.
 *
 * 이미 process.env 에 있는 값은 덮어쓰지 않는다 —
 * 셸에서 준 값(CI·일회성 실행)이 파일보다 우선이어야 한다.
 */

'use strict';

const fs = require('fs');
const path = require('path');

let loadedFrom = null;

/** KEY=VALUE 한 줄 파싱. 따옴표와 주석을 걷어낸다. */
function parseLine(line) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;

  const eq = trimmed.indexOf('=');
  if (eq < 1) return null;

  const key = trimmed.slice(0, eq).trim().replace(/^export\s+/, '');
  let value = trimmed.slice(eq + 1).trim();

  // 따옴표로 감싼 값은 그 안이 원문이다 — 안에 # 이 있어도 주석이 아니다
  const quoted = /^(['"])([\s\S]*)\1$/.exec(value);
  if (quoted) value = quoted[2];
  else value = value.split(' #')[0].trim();   // 따옴표가 없을 때만 뒤쪽 주석 제거

  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) return null;
  return { key, value };
}

/** startDir 에서 위로 올라가며 .env 를 찾는다. 없으면 null. */
function findEnvFile(startDir) {
  let dir = startDir || __dirname;
  for (let i = 0; i < 6; i++) {                 // 루트까지 무한히 올라가지 않게 상한
    const candidate = path.join(dir, '.env');
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) break;                  // 드라이브 루트 도달
    dir = parent;
  }
  return null;
}

/**
 * .env 를 process.env 에 로드한다. 여러 번 불러도 파일은 한 번만 읽는다.
 * @returns {string|null} 실제로 읽은 파일 경로 (없으면 null)
 */
function loadEnv(startDir) {
  if (loadedFrom) return loadedFrom;

  const file = findEnvFile(startDir);
  if (!file) return null;

  const text = fs.readFileSync(file, 'utf8');
  text.split(/\r?\n/).forEach((line) => {
    const kv = parseLine(line);
    if (!kv) return;
    if (process.env[kv.key] === undefined) process.env[kv.key] = kv.value;  // 셸 값이 우선
  });

  loadedFrom = file;
  return file;
}

/**
 * 필수 환경변수를 꺼낸다. 없으면 어디에 무엇을 넣어야 하는지까지 알려주고 throw.
 * 값 자체는 절대 로그에 찍지 않는다.
 */
function requireEnv(key) {
  const file = loadEnv();
  const value = process.env[key];
  if (!value) {
    throw new Error(
      `${key} 가 설정돼 있지 않습니다.\n` +
      `  → ${file ? file : '프로젝트 상위 폴더의 .env'} 에 ${key}=... 을 넣어 주세요.\n` +
      '  → .env 는 .gitignore 에 포함돼 있어 커밋되지 않습니다.'
    );
  }
  return value;
}

module.exports = { loadEnv, requireEnv, findEnvFile, parseLine };
