'use client';

import { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';

/**
 * 해석문 — /api/interpret 을 SSE 로 읽어 오는 대로 채운다
 *
 * [로딩 원칙]
 *   계산 결과(위 카드들)는 이미 화면에 있다. 이 카드만 "생성 중" 상태로 두고
 *   전체 화면을 막지 않는다 — 해석은 20~30초가 걸리는데 그동안 아무것도 못 보면
 *   사용자가 떠난다.
 *
 * [중복 호출 방지]
 *   React 개발 모드의 StrictMode 는 effect 를 두 번 실행한다. 가드가 없으면
 *   **GPT 를 두 번 부르고 돈도 두 번 나간다.** ref 로 한 번만 부르게 막는다.
 *   서버에도 파일 캐시 가드가 있지만, 두 요청이 동시에 출발하면 둘 다 캐시를
 *   못 보므로 클라이언트 쪽 가드가 필요하다.
 */

type Phase = 'idle' | 'streaming' | 'done' | 'error';

export function Interpretation({ id, initialText }: { id: string; initialText?: string | null }) {
  const [text, setText] = useState(initialText ?? '');
  const [phase, setPhase] = useState<Phase>(initialText ? 'done' : 'idle');
  const [error, setError] = useState('');
  const started = useRef(false);

  useEffect(() => {
    if (initialText) return;            // 이미 저장된 해석이 있으면 부르지 않는다
    if (started.current) return;        // StrictMode 이중 실행 차단
    started.current = true;

    const controller = new AbortController();

    (async () => {
      setPhase('streaming');
      try {
        const res = await fetch('/api/interpret', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id }),
          signal: controller.signal
        });

        if (!res.ok || !res.body) {
          const msg = await res.json().catch(() => null);
          throw new Error(msg?.message || `해석 요청이 실패했습니다 (HTTP ${res.status}).`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          // SSE 는 빈 줄 두 개로 이벤트를 나눈다
          let sep;
          while ((sep = buffer.indexOf('\n\n')) >= 0) {
            const raw = buffer.slice(0, sep).trim();
            buffer = buffer.slice(sep + 2);
            if (!raw.startsWith('data:')) continue;

            let ev: any;
            try { ev = JSON.parse(raw.slice(5).trim()); } catch { continue; }

            if (ev.type === 'delta') setText((t) => t + ev.text);
            else if (ev.type === 'cached') setText(ev.text);
            else if (ev.type === 'done') setPhase('done');
            else if (ev.type === 'error') { setError(ev.message); setPhase('error'); }
          }
        }
        // done 이벤트 없이 스트림이 끊긴 경우 — 받은 만큼은 보여 준다
        setPhase((p) => (p === 'streaming' ? 'done' : p));
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
        setError(e instanceof Error ? e.message : String(e));
        setPhase('error');
      }
    })();

    return () => controller.abort();
  }, [id, initialText]);

  return (
    <section className="card">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 className="text-[17px] font-bold text-ink-900">해석</h2>
        {phase === 'streaming' ? (
          <span className="text-[13px] font-medium text-brand">생성 중…</span>
        ) : null}
      </div>

      {/* 아직 한 글자도 안 왔을 때 — 뼈대만 보여 준다 */}
      {phase === 'streaming' && !text ? (
        <div className="space-y-2.5 py-1">
          <div className="skeleton h-4 w-1/3" />
          <div className="skeleton h-3.5 w-full" />
          <div className="skeleton h-3.5 w-[92%]" />
          <div className="skeleton h-3.5 w-[76%]" />
          <p className="pt-2 text-[13px] leading-relaxed text-ink-500">
            위 계산 결과를 근거로 해석을 만들고 있습니다. 20~30초 정도 걸립니다.
          </p>
        </div>
      ) : null}

      {text ? (
        <div className="prose-saju text-[15px]">
          <ReactMarkdown>{text}</ReactMarkdown>
          {phase === 'streaming' ? <span className="caret" /> : null}
        </div>
      ) : null}

      {phase === 'error' ? (
        <div className="rounded-xl bg-ink-100 px-3 py-3">
          <p className="text-[14px] font-semibold text-ink-900">해석을 만들지 못했습니다.</p>
          <p className="mt-1 whitespace-pre-line text-[13px] leading-relaxed text-ink-500">{error}</p>
          <p className="mt-2 text-[13px] text-ink-500">
            위 계산 결과는 정상입니다. 새로고침하면 해석만 다시 시도합니다.
          </p>
        </div>
      ) : null}

      {phase === 'done' && text ? (
        <p className="mt-4 border-t border-ink-100 pt-3 text-[12px] leading-relaxed text-ink-500">
          이 해석은 위 계산 결과를 근거로 생성된 것이며, 의학적·법적 판단이나 확정된 예언이 아닙니다.
        </p>
      ) : null}
    </section>
  );
}
