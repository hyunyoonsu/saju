/**
 * GET /api/admin/export?key=... — 결과 전체를 JSON 파일 하나로 내려받는다
 *
 * zip 대신 JSON 한 덩어리로 주는 이유:
 *   · 새 의존성(archiver 등)을 붙이지 않아도 된다
 *   · Windows 에서 별도 프로그램 없이 바로 열린다
 *   · 축약본과 해석문이 id 로 묶여 있어 나중에 다시 쓰기 쉽다
 *
 * 감사용 원본(result_original)은 넣지 않는다 — 용량이 몇 배이고,
 * 화면·해석의 근거는 축약본이다(README 불변식). 필요하면 railway ssh 로 받는다.
 */

import { exportAll } from '@/lib/storage';
import { checkAdminKey, keyFromRequest } from '@/lib/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const p2 = (n: number) => String(n).padStart(2, '0');

export async function GET(request: Request) {
  const auth = checkAdminKey(keyFromRequest(request));
  if (!auth.ok) return Response.json({ message: auth.message }, { status: auth.status });

  const data = exportAll();
  const now = new Date();
  const stamp =
    `${now.getFullYear()}${p2(now.getMonth() + 1)}${p2(now.getDate())}` +
    `-${p2(now.getHours())}${p2(now.getMinutes())}`;

  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': `attachment; filename="saju-export-${stamp}.json"`,
      'Cache-Control': 'no-store'
    }
  });
}
