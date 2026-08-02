/**
 * POST /api/saju — 계산 → 저장 → { id, summary } 반환
 *
 * 해석은 여기서 하지 않는다. 지표를 먼저 보여 주고 해석은 뒤이어 스트리밍으로
 * 채우는 구조라(요구사항 7번 로딩 UX), 계산과 해석을 한 요청에 묶으면
 * 사용자가 수십 초 동안 빈 화면을 본다.
 */

import { NextResponse } from 'next/server';

import { calculateSajuForWeb, ValidationError } from '@/lib/serverSaju';
import { generateId, saveResult } from '@/lib/storage';

export const runtime = 'nodejs';        // 엔진이 fs 를 쓴다 — edge 에서는 못 돈다
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: '요청 형식이 올바르지 않습니다 (JSON 이 아닙니다).' }, { status: 400 });
  }

  try {
    const calc = await calculateSajuForWeb(body as any);

    const id = generateId();
    saveResult(id, {
      name: calc.name || 'user',
      input: calc.input,
      result: calc.result,
      timeUnknown: calc.timeUnknown,
      birthplace: calc.birthplace,
      summary: calc.summary
    });

    // 화면이 쓰는 것은 축약본뿐이다. 감사용 원본(result_original)은 응답에 넣지 않는다 —
    // 사용자가 보는 근거와 LLM 이 해석한 근거가 같아야 한다(README 불변식).
    return NextResponse.json({ id, summary: calc.summary }, { status: 200 });
  } catch (err) {
    if (err instanceof ValidationError) {
      return NextResponse.json(
        { message: '입력을 확인해 주세요.', errors: err.errors },
        { status: 400 }
      );
    }
    const message = err instanceof Error ? err.message : String(err);
    console.error('[api/saju]', message);
    return NextResponse.json({ message: '계산 중 오류가 발생했습니다: ' + message }, { status: 500 });
  }
}
