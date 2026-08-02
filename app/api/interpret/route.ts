/**
 * POST /api/interpret — 저장된 축약본으로 해석 생성 (SSE 스트리밍)
 *
 * [중복 과금 방지]
 *   interpretation/{id}.md 가 이미 있으면 **GPT 를 부르지 않고** 저장된 내용을 보낸다.
 *   결과 화면은 새로고침·재방문이 잦아서, 이 가드가 없으면 볼 때마다 돈이 나간다.
 *
 * [이벤트 형식]
 *   data: {"type":"cached","text":"..."}     저장돼 있던 해석 (한 번에)
 *   data: {"type":"delta","text":"..."}      생성 중 조각
 *   data: {"type":"done","model":...}        정상 종료
 *   data: {"type":"error","message":"..."}   실패 (스트림 도중에도 올 수 있다)
 *
 *   HTTP 상태로 실패를 알릴 수 없는 이유: 첫 조각을 보낸 뒤에는 이미 200 이 나갔다.
 *   그래서 실패를 **본문 이벤트로** 전달한다. 클라이언트는 error 이벤트를 반드시 처리할 것.
 */

import { loadResult, hasInterpretation, loadInterpretation, saveInterpretation, isValidId } from '@/lib/storage';
import { streamInterpretation, MODEL } from '@/lib/interpretStream';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;          // 해석은 20~30초, 넉넉히

const encoder = new TextEncoder();
const sse = (obj: unknown) => encoder.encode(`data: ${JSON.stringify(obj)}\n\n`);

const SSE_HEADERS = {
  'Content-Type': 'text/event-stream; charset=utf-8',
  'Cache-Control': 'no-cache, no-transform',
  Connection: 'keep-alive',
  'X-Accel-Buffering': 'no'      // 프록시가 스트림을 모아 두지 않게
};

export async function POST(request: Request) {
  let id: unknown;
  try {
    id = (await request.json())?.id;
  } catch {
    return Response.json({ message: '요청 형식이 올바르지 않습니다.' }, { status: 400 });
  }

  if (!isValidId(id)) {
    return Response.json({ message: '잘못된 id 형식입니다.' }, { status: 400 });
  }

  const summary = loadResult(id);
  if (!summary) {
    return Response.json({ message: '해당 id 의 계산 결과가 없습니다.' }, { status: 404 });
  }

  // 이미 만들어 둔 해석이 있으면 그걸 준다 (GPT 재호출 없음)
  if (hasInterpretation(id)) {
    const cached = loadInterpretation(id);
    if (cached) {
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(sse({ type: 'cached', text: cached }));
          controller.enqueue(sse({ type: 'done', cached: true }));
          controller.close();
        }
      });
      return new Response(stream, { headers: SSE_HEADERS });
    }
  }

  const stream = new ReadableStream({
    async start(controller) {
      const send = (obj: unknown) => {
        try { controller.enqueue(sse(obj)); } catch { /* 클라이언트가 이미 떠났다 */ }
      };

      try {
        const full = await streamInterpretation(summary, {
          onDelta: (text) => send({ type: 'delta', text })
        });

        // 저장은 스트리밍이 끝난 뒤에 한 번만 — 중간에 끊긴 반쪽 해석을 남기지 않는다.
        let savedPath: string | null = null;
        try {
          savedPath = saveInterpretation(id as string, full, { model: MODEL });
        } catch (e) {
          // 저장 실패로 화면의 해석까지 날릴 이유는 없다. 로그만 남기고 진행한다.
          console.error('[api/interpret] 해석 저장 실패:', e instanceof Error ? e.message : e);
        }

        send({ type: 'done', model: MODEL, saved: !!savedPath });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error('[api/interpret]', message);
        send({ type: 'error', message });
      } finally {
        try { controller.close(); } catch { /* 이미 닫혔다 */ }
      }
    }
  });

  return new Response(stream, { headers: SSE_HEADERS });
}
