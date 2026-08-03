/**
 * GET /api/result/[id] — 저장된 축약본 + 해석(있으면) 반환
 * 결과 화면 새로고침·재방문에 쓴다.
 *
 * 축약본만 내보낸다. `result_original/` 의 감사용 필드(원시 인덱스, 보정 내부값,
 * 절기 정밀 타임스탬프)는 화면에 나가지 않는다 — 사용자가 보는 근거와
 * LLM 이 해석한 근거가 같아야 한다(README 화면 ⊇ 축약본 불변식).
 */

import { loadResult, loadInterpretation, isValidId } from '@/lib/storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  if (!isValidId(id)) {
    return Response.json({ message: '잘못된 id 형식입니다.' }, { status: 400 });
  }

  const summary = loadResult(id);
  if (!summary) {
    return Response.json({ message: '결과를 찾을 수 없습니다.' }, { status: 404 });
  }

  return Response.json({
    id,
    summary,
    interpretation: loadInterpretation(id)   // 없으면 null
  });
}
