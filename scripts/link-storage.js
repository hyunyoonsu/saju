/**
 * 영구 볼륨 연결 — 배포 환경에서 서버 시작 전에 1회 실행한다
 *
 * [왜 필요한가]
 *   결과는 파일로 저장된다: result/ · result_original/ · interpretation/ (세 폴더).
 *   그런데 Railway·Render 는 보통 **서비스당 볼륨 하나**를 한 경로에만 마운트한다.
 *   세 폴더를 각각 마운트할 수 없으니, 볼륨 안에 세 폴더를 만들고 프로젝트 루트에서
 *   심볼릭 링크로 가리키게 한다. `fs.writeFileSync` 는 링크를 따라가므로
 *   **기존 저장 코드(output/saveResult.js)를 고치지 않아도** 볼륨에 쓰인다.
 *
 * [사용법]
 *   SAJU_STORAGE_DIR=/data npm start
 *     → /data/result 등을 만들고 ./result 를 그쪽으로 링크한다.
 *   SAJU_STORAGE_DIR 이 없으면 아무것도 하지 않는다(로컬 개발은 그대로 프로젝트 폴더에 저장).
 *
 * [안전장치]
 *   이미 파일이 들어 있는 실제 폴더는 건드리지 않는다 — 링크로 바꾸면서 기존 결과를
 *   덮거나 잃으면 안 되므로, 비어 있지 않으면 볼륨으로 **옮긴 뒤** 링크한다.
 */

'use strict';

const fs = require('fs');
const path = require('path');

const FOLDERS = ['result', 'result_original', 'interpretation'];
const ROOT = path.join(__dirname, '..');
const DATA_DIR = process.env.SAJU_STORAGE_DIR;

function log(msg) {
  console.error('[link-storage] ' + msg);
}

/**
 * Windows 는 심볼릭 링크에 관리자 권한이 필요하지만, 디렉터리 junction 은 권한 없이 된다.
 * Linux(배포 환경)에서는 'dir' 이 정상 동작한다.
 */
const LINK_TYPE = process.platform === 'win32' ? 'junction' : 'dir';

/**
 * 링크를 만들 수 있는지 **먼저** 확인한다.
 * 파일을 옮긴 뒤에 링크가 실패하면 결과물이 엉뚱한 곳에 남고 앱은 못 찾는다 —
 * 실제로 그렇게 한 번 깨졌다. 그래서 옮기기 전에 권한을 시험해 본다.
 */
function probeLink(dir) {
  const target = path.join(dir, '.linkprobe-target');
  const link = path.join(dir, '.linkprobe-link');
  try {
    fs.mkdirSync(target, { recursive: true });
    try { fs.rmSync(link, { recursive: true, force: true }); } catch { /* 없으면 됨 */ }
    fs.symlinkSync(target, link, LINK_TYPE);
    return true;
  } catch {
    return false;
  } finally {
    try { fs.rmSync(link, { recursive: true, force: true }); } catch { /* 무시 */ }
    try { fs.rmSync(target, { recursive: true, force: true }); } catch { /* 무시 */ }
  }
}

function main() {
  if (!DATA_DIR) {
    log('SAJU_STORAGE_DIR 이 없어 건너뜁니다 (로컬 개발 모드 — 프로젝트 폴더에 저장).');
    return;
  }

  /**
   * 볼륨 경로가 프로젝트 안이면 거부한다.
   *
   * 실제로 사고가 났다 — 상위 .env 에 다른 프로젝트가 쓰는 `SAJU_DATA_DIR=data` 가 있어서
   * 저장 폴더 세 개가 `<프로젝트>/data/` 안으로 링크됐고, data/ 는 커밋 대상이라
   * **개인 결과 파일이 저장소에 올라갔다.** 볼륨은 프로젝트 밖의 절대경로여야 한다
   * (Railway·Render 의 마운트 경로는 `/data` 처럼 루트 기준이다).
   * 그래서 환경변수 이름도 SAJU_STORAGE_DIR 로 바꿔 이름 충돌을 없앴다.
   */
  const resolved = path.resolve(DATA_DIR);
  const rel = path.relative(path.resolve(ROOT), resolved);
  if (!rel.startsWith('..') && !path.isAbsolute(rel)) {
    throw new Error(
      `SAJU_STORAGE_DIR 이 프로젝트 안을 가리킵니다: ${resolved}\n` +
      '  볼륨은 프로젝트 밖의 절대경로여야 합니다 (예: /data).\n' +
      '  프로젝트 안으로 링크하면 개인 결과 파일이 저장소에 커밋될 수 있습니다.\n' +
      '  파일은 아직 하나도 옮기지 않았습니다.'
    );
  }

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    log(`볼륨 폴더 생성: ${DATA_DIR}`);
  }

  if (!probeLink(DATA_DIR)) {
    throw new Error(
      `이 환경에서는 폴더 링크를 만들 수 없습니다 (${DATA_DIR}).\n` +
      '  · Linux(Railway·Render)에서는 정상 동작합니다.\n' +
      '  · Windows 로컬에서 시험하려면 개발자 모드를 켜거나, SAJU_STORAGE_DIR 없이 실행하세요.\n' +
      '  파일은 아직 하나도 옮기지 않았습니다.'
    );
  }

  for (const name of FOLDERS) {
    const target = path.join(DATA_DIR, name);   // 볼륨 안 (실제 저장 위치)
    const link = path.join(ROOT, name);         // 프로젝트 루트 (코드가 보는 경로)

    if (!fs.existsSync(target)) fs.mkdirSync(target, { recursive: true });

    let stat = null;
    try { stat = fs.lstatSync(link); } catch { /* 없음 */ }

    if (stat && stat.isSymbolicLink()) {
      const cur = fs.readlinkSync(link);
      if (path.resolve(ROOT, cur) === path.resolve(target)) { log(`${name}: 이미 연결됨`); continue; }
      fs.unlinkSync(link);                       // 다른 곳을 가리키면 다시 건다
    } else if (stat && stat.isDirectory()) {
      // 실제 폴더가 있다 — 내용이 있으면 볼륨으로 옮기고 나서 링크한다
      const entries = fs.readdirSync(link);
      for (const f of entries) {
        const from = path.join(link, f);
        const to = path.join(target, f);
        if (!fs.existsSync(to)) fs.renameSync(from, to);
      }
      if (entries.length) log(`${name}: 기존 파일 ${entries.length}개를 볼륨으로 옮겼습니다`);
      fs.rmSync(link, { recursive: true, force: true });
    }

    fs.symlinkSync(target, link, LINK_TYPE);
    log(`${name} → ${target}`);
  }

  log('볼륨 연결 완료.');
}

try {
  main();
} catch (err) {
  // 연결 실패는 치명적이다 — 그대로 뜨면 결과가 컨테이너 재시작마다 사라진다.
  console.error('[link-storage] 실패: ' + err.message);
  console.error('  → 볼륨 마운트 경로와 SAJU_STORAGE_DIR 이 일치하는지 확인하세요.');
  process.exit(1);
}
