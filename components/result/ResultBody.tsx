'use client';

import { useEffect, useRef, useState } from 'react';

import { InterpretSections } from './InterpretSections';

/**
 * 결과 본문 — 지표 카드(children)와 해석 카드를 함께 감싸고 해석 생성 상태를 소유한다.
 *
 * [왜 상태가 여기 있는가]
 *   "생성 중" 배너는 지표 카드 **위**에, 해석은 지표 **아래**에 있다. 두 위치가
 *   같은 상태를 봐야 하므로 상태를 이 컴포넌트로 끌어올렸다. children 은 서버에서
 *   이미 만들어져 넘어오므로 **지표의 SSR 은 그대로다** — 첫 페인트에 다 들어 있다.
 *
 * [생성 중에는 해석을 보여 주지 않는다]
 *   예전에는 스트리밍 조각을 그대로 뿌렸지만, 지금은 아홉 항목이 모두 길어져
 *   글이 차오르는 동안 화면이 계속 늘어난다. 그래서 다 만들어진 뒤 한 번에
 *   보여 주고 그리로 스크롤한다. 그동안 지표는 계속 읽을 수 있다.
 *   ⚠ 그만큼 대기가 길어지므로 배너에 **경과 초**를 띄운다 — 멈춘 게 아니라는 신호다.
 *
 * [중복 호출 방지]
 *   React StrictMode 는 개발 모드에서 effect 를 두 번 실행한다. 가드가 없으면
 *   **GPT 를 두 번 부르고 돈도 두 번 나간다.** ref 로 한 번만 부르게 막는다.
 *   서버에도 파일 캐시 가드가 있지만, 두 요청이 동시에 출발하면 둘 다 캐시를
 *   못 보므로 클라이언트 쪽 가드가 필요하다.
 *
 * [저장된 해석이 있으면 아무 일도 하지 않는다]
 *   재방문·새로고침이다. 배너도 스크롤도 없이 바로 완성 화면을 보여 준다 —
 *   다시 열었을 뿐인데 화면이 저절로 움직이면 놀란다.
 */

type Phase = 'idle' | 'streaming' | 'done' | 'error';

export function ResultBody({
  id,
  initialText,
  children
}: {
  id: string;
  initialText?: string | null;
  children: React.ReactNode;
}) {
  const [text, setText] = useState(initialText ?? '');
  const [phase, setPhase] = useState<Phase>(initialText ? 'done' : 'idle');
  const [error, setError] = useState('');
  const [elapsed, setElapsed] = useState(0);

  const started = useRef(false);
  const interpretRef = useRef<HTMLDivElement>(null);
  const shouldScroll = useRef(false);   // 이번 방문에서 생성한 경우에만 스크롤

  // 경과 초 — 배너가 떠 있는 동안만 센다
  useEffect(() => {
    if (phase !== 'streaming') return;
    const t = setInterval(() => setElapsed((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  // 생성이 끝나면 해석 카드로 스크롤 (이번 방문에서 생성했을 때만)
  useEffect(() => {
    if (phase !== 'done' || !shouldScroll.current) return;
    shouldScroll.current = false;
    interpretRef.current?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'start'
    });
  }, [phase]);

  useEffect(() => {
    if (initialText) return;            // 이미 저장된 해석이 있으면 부르지 않는다
    if (started.current) return;        // StrictMode 이중 실행 차단
    started.current = true;

    const controller = new AbortController();

    (async () => {
      setPhase('streaming');
      shouldScroll.current = true;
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
        let acc = '';                    // 조각을 모아 두었다가 끝나면 한 번에 넘긴다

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

            if (ev.type === 'delta') acc += ev.text;
            else if (ev.type === 'cached') { acc = ev.text; shouldScroll.current = false; }
            else if (ev.type === 'done') { setText(acc); setPhase('done'); }
            else if (ev.type === 'error') { setError(ev.message); setPhase('error'); }
          }
        }
        // done 이벤트 없이 스트림이 끊긴 경우 — 받은 만큼은 보여 준다
        setPhase((p) => {
          if (p !== 'streaming') return p;
          setText(acc);
          return 'done';
        });
      } catch (e) {
        if ((e as Error).name === 'AbortError') return;
        setError(e instanceof Error ? e.message : String(e));
        setPhase('error');
      }
    })();

    return () => controller.abort();
  }, [id, initialText]);

  return (
    <div className="space-y-3">
      {phase === 'streaming' ? <GeneratingBanner elapsed={elapsed} /> : null}

      {children}

      <section className="card" ref={interpretRef}>
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="text-[17px] font-bold text-ink-900">해석</h2>
        </div>

        {phase === 'streaming' ? (
          <p className="py-1 text-[14px] leading-relaxed text-ink-500">
            위 계산 결과를 근거로 해석을 만들고 있습니다. 다 만들어지면 여기에 표시됩니다.
          </p>
        ) : null}

        {text ? <InterpretSections text={text} /> : null}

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
    </div>
  );
}

/** 지표 카드 위에 뜨는 생성 중 배너 */
function GeneratingBanner({ elapsed }: { elapsed: number }) {
  return (
    <section className="card" aria-live="polite">
      <p className="text-[16px] font-bold text-ink-900">
        결과 생성중입니다
        {elapsed >= 3 ? <span className="tnum ml-2 text-[14px] font-medium text-ink-500">{elapsed}초</span> : null}
      </p>

      <div className="mt-3 flex gap-1.5" aria-hidden>
        <span className="dot" />
        <span className="dot" style={{ animationDelay: '0.16s' }} />
        <span className="dot" style={{ animationDelay: '0.32s' }} />
      </div>

      <p className="mt-3 text-[13px] leading-relaxed text-ink-500">
        아래 계산 결과는 지금 바로 보실 수 있습니다. 해석이 완성되면 그 자리로 이동합니다.
      </p>
    </section>
  );
}
