'use client';

/**
 * 오행 분포 + 십신 분포
 *
 * 막대는 테두리 없이 채움만으로 그린다(디자인 규칙: 선 색 없음).
 * 없는 십신(`tenGods.absent`)을 반드시 함께 보여 준다 — 프롬프트가 해석에
 * 반영하도록 지시하는 항목이라, 화면에 없으면 "화면에 없는 근거를 인용"하는
 * 상태가 된다(README 화면 ⊇ 축약본 불변식).
 *
 * 막대 아래 한 줄은 percentages 가 겉오행만 센다는 안내다. 해석문은 지장간까지
 * 보고 "0%지만 통근했다"고 쓰는데, 그 근거가 이 카드가 아니라 팔자표에 있어
 * 안내가 없으면 화면과 해석이 어긋나 보인다. 파·해 집계 제외 안내(report.js)와
 * 같은 취지이며, 판정이 아니라 오독 방지 문구라 새 필드로 빼지 않는다.
 */

import type { SajuSummary } from '@/lib/sajuSummary';

const ORDER = ['목', '화', '토', '금', '수'] as const;

const COLOR: Record<string, string> = {
  목: 'var(--color-wood)',
  화: 'var(--color-fire)',
  토: 'var(--color-earth)',
  금: 'var(--color-metal)',
  수: 'var(--color-water)'
};

export function FiveElements({ summary }: { summary: SajuSummary }) {
  // 타입이 존재를 보장하므로 `?? {}` 같은 방어 코드를 두지 않는다.
  // 파일이 깨져 있으면 결과 페이지가 그 전에 404 로 걸러 낸다(loadResult → notFound).
  const fe = summary.fiveElements;
  const pct = fe.percentages;
  const max = Math.max(1, ...ORDER.map((k) => pct[k] ?? 0));

  const dist = summary.tenGods.distribution;
  const absent = summary.tenGods.absent;

  return (
    <section className="card">
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="text-[17px] font-bold text-ink-900">오행 분포</h2>
        <span className="text-[13px] text-ink-500">
          균형 <span className="tnum font-semibold text-ink-700">{fe.balance}</span>
        </span>
      </div>

      <div className="space-y-2.5">
        {ORDER.map((k) => {
          const v = pct[k] ?? 0;
          const strongest = fe.strongest === k;
          const weakest = fe.weakest === k;
          return (
            <div key={k} className="flex items-center gap-3">
              <span
                className="w-[18px] shrink-0 text-center text-[15px] font-bold"
                style={{ color: COLOR[k] }}
              >
                {k}
              </span>

              <div className="h-[10px] flex-1 overflow-hidden rounded-full bg-ink-100">
                <div
                  className="h-full rounded-full transition-[width] duration-500"
                  style={{ width: `${(v / max) * 100}%`, background: COLOR[k] }}
                />
              </div>

              <span className="tnum w-[38px] shrink-0 text-right text-[13px] font-semibold text-ink-700">
                {v}%
              </span>
              <span className="w-[30px] shrink-0 text-[11px] font-semibold">
                {strongest ? <span className="text-ink-500">최강</span> : null}
                {weakest ? <span className="text-ink-500">최약</span> : null}
              </span>
            </div>
          );
        })}
      </div>

      <p className="mt-3 text-[12px] leading-relaxed text-ink-500">
        천간·지지에 드러난 글자만 집계합니다 — 0%라도 그 오행이 팔자표의 지장간에 있을 수 있습니다.
      </p>

      {/* 십신 분포 */}
      <div className="mt-6 border-t border-ink-100 pt-5">
        <h3 className="mb-2.5 text-[15px] font-bold text-ink-900">십신 분포</h3>
        <div className="flex flex-wrap gap-1.5">
          {Object.entries(dist).map(([name, count]) => (
            <span
              key={name}
              className="inline-flex items-center gap-1 rounded-lg bg-ink-100 px-2.5 py-1.5 text-[13px] font-medium text-ink-700"
            >
              {name}
              {count > 1 ? (
                <span className="tnum rounded bg-white/70 px-1 text-[11px] text-ink-500">{count}</span>
              ) : null}
            </span>
          ))}
        </div>

        {absent.length ? (
          <div className="mt-3">
            <p className="mb-1.5 text-[13px] font-semibold text-ink-500">없는 십신</p>
            <div className="flex flex-wrap gap-1.5">
              {absent.map((name) => (
                <span
                  key={name}
                  className="rounded-lg bg-ink-50 px-2.5 py-1.5 text-[13px] font-medium text-ink-300"
                >
                  {name}
                </span>
              ))}
            </div>
            <p className="mt-2 text-[12px] leading-relaxed text-ink-500">
              없는 십신은 그 영역이 약하거나 다른 방식으로 채워진다는 뜻으로 해석에 반영됩니다.
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
