/**
 * 관리자 기능 인증 — 결과 목록·내려받기는 아무나 보면 안 된다
 *
 * [기본은 꺼짐]
 *   `ADMIN_KEY` 환경변수가 없으면 관리자 기능 자체가 **동작하지 않는다.**
 *   기본값을 두거나 "키 없으면 통과" 로 만들면, 설정을 잊은 순간
 *   남의 생년월일 목록이 공개된다. 그래서 꺼진 상태가 기본이다.
 *
 * [키를 로그에 남기지 않는다]
 *   실패해도 받은 값을 찍지 않는다. 로그는 배포 플랫폼에 남는다.
 */

import crypto from 'node:crypto';

import { ensureEnvLoaded } from './legacy';

export type AuthResult =
  | { ok: true }
  | { ok: false; status: 404 | 401; message: string };

/** 길이가 달라도 비교 시간이 값에 따라 달라지지 않게 한다 */
function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/**
 * 요청의 key 를 검사한다.
 * @param provided  쿼리스트링 `?key=` 또는 헤더 `x-admin-key` 로 받은 값
 */
export function checkAdminKey(provided: string | null | undefined): AuthResult {
  ensureEnvLoaded();                     // .env 가 상위 폴더에 있을 수 있다
  const expected = process.env.ADMIN_KEY;

  if (!expected) {
    // 404 로 답한다 — 401 을 주면 "관리자 화면이 존재한다"는 사실이 드러난다
    return {
      ok: false,
      status: 404,
      message: '관리자 기능이 켜져 있지 않습니다. ADMIN_KEY 환경변수를 설정하세요.'
    };
  }
  if (expected.length < 16) {
    return {
      ok: false,
      status: 404,
      message: 'ADMIN_KEY 가 너무 짧습니다. 16자 이상으로 설정하세요.'
    };
  }
  if (!provided || !safeEqual(provided, expected)) {
    return { ok: false, status: 401, message: '접근 권한이 없습니다.' };
  }
  return { ok: true };
}

/** 요청에서 key 를 꺼낸다 (쿼리 또는 헤더) */
export function keyFromRequest(request: Request): string | null {
  const url = new URL(request.url);
  return url.searchParams.get('key') || request.headers.get('x-admin-key');
}

/** 관리자 기능이 켜져 있는지 (서버 컴포넌트에서 화면을 감출 때 씀) */
export function isAdminEnabled(): boolean {
  ensureEnvLoaded();
  const k = process.env.ADMIN_KEY;
  return !!k && k.length >= 16;
}
