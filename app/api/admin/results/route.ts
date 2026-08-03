/**
 * GET /api/admin/results?key=... — 저장된 결과 목록 (최신순)
 *
 * ADMIN_KEY 가 없으면 404 로 답한다 — 관리자 기능의 존재 자체를 드러내지 않는다.
 * 목록에는 이름·생년월일이 들어 있으므로 인증 없이 절대 내보내지 않는다.
 */

import { listResults } from '@/lib/storage';
import { checkAdminKey, keyFromRequest } from '@/lib/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = checkAdminKey(keyFromRequest(request));
  if (!auth.ok) return Response.json({ message: auth.message }, { status: auth.status });

  const items = listResults();
  return Response.json({ count: items.length, results: items });
}
