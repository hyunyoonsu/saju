'use client';

/**
 * 사주팔자 4기둥 표
 *
 * 렌더링 근거는 **축약본(result/)뿐**이다. result_original 의 감사용 필드
 * (원시 인덱스·보정 내부값·정밀 타임스탬프)는 화면에 올리지 않는다 —
 * 사용자가 보는 근거와 LLM 이 해석한 근거가 같아야 한다.
 *
 * 일간(일주 천간)은 사주의 주인이라 시각적으로 강조한다.
 * 시각 미상이면 시주 칸에 그 사실을 명시한다 — 값이 그럴듯하게 채워져 있어서
 * 표시가 없으면 사실로 읽힌다.
 */

import type { HiddenStem, SajuSummary } from '@/lib/sajuSummary';

const ELEMENT_COLOR: Record<string, string> = {
  목: 'var(--color-wood)',
  화: 'var(--color-fire)',
  토: 'var(--color-earth)',
  금: 'var(--color-metal)',
  수: 'var(--color-water)'
};

/** "신(금)" → { name: '신', element: '금' } */
function parse(label: string | undefined) {
  if (!label) return { name: '', element: '' };
  const m = /^(.+?)\(([목화토금수])\)$/.exec(label);
  return m ? { name: m[1], element: m[2] } : { name: label, element: '' };
}

const COLUMNS = [
  { key: 'year', label: '년주' },
  { key: 'month', label: '월주' },
  { key: 'day', label: '일주' },
  { key: 'time', label: '시주' }
] as const;

export function PaljaTable({ summary }: { summary: SajuSummary }) {
  const timeUnknown = summary.meta.timeUnknown;
  const pillars = summary.pillars;   // 기둥은 없을 수 있어 Partial — 아래에서 개별 확인

  return (
    <section className="card">
      <div className="mb-4 flex items-baseline justify-between">
        <h2 className="text-[17px] font-bold text-ink-900">사주팔자</h2>
        <span className="text-[13px] text-ink-500">{summary.sajuString}</span>
      </div>

      <div className="-mx-1 overflow-x-auto">
        <div className="grid min-w-[320px] grid-cols-4 gap-2 px-1">
          {COLUMNS.map((col) => {
            const p = pillars[col.key];
            if (!p) return <div key={col.key} />;

            const stem = parse(p.stem);
            const branch = parse(p.branch);
            const isDay = col.key === 'day';
            const dim = col.key === 'time' && timeUnknown;

            return (
              <div key={col.key} className={dim ? 'opacity-60' : ''}>
                <p className="mb-1.5 text-center text-[12px] font-semibold text-ink-300">
                  {isDay ? <span className="text-brand">일주 (나)</span> : col.label}
                </p>

                <div className={`rounded-2xl px-1 py-3 text-center ${isDay ? 'bg-brand-soft' : 'bg-ink-100'}`}>
                  {/* 천간 */}
                  <p
                    className={`leading-none ${isDay ? 'text-[30px] font-bold' : 'text-[26px] font-semibold'}`}
                    style={{ color: ELEMENT_COLOR[stem.element] ?? 'var(--color-ink-900)' }}
                  >
                    {stem.name}
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-500">{p.stemTenGod}</p>

                  <div className="mx-auto my-2 h-px w-6 bg-white/70" />

                  {/* 지지 */}
                  <p
                    className="text-[26px] font-semibold leading-none"
                    style={{ color: ELEMENT_COLOR[branch.element] ?? 'var(--color-ink-900)' }}
                  >
                    {branch.name}
                  </p>
                  <p className="mt-0.5 text-[11px] text-ink-500">{p.branchTenGod}</p>
                </div>

                {/* 지장간 — 글자와 십신을 좌우로 갈라 네 기둥의 줄이 서로 맞게 한다 */}
                <div className="mt-2 space-y-0.5">
                  {p.hiddenStems.map((h: HiddenStem, i: number) => (
                    <p key={i} className="flex items-baseline justify-center gap-1 text-[11px] leading-snug">
                      <span className="font-medium text-ink-700">{parse(h.stem).name}</span>
                      <span className="text-ink-300">{h.tenGod}</span>
                    </p>
                  ))}
                </div>

                {/* 십이운성 · 십이신살 */}
                <div className="mt-2 space-y-1">
                  {p.twelveStage ? (
                    <p className="rounded-lg bg-ink-100 py-1 text-center text-[11px] font-medium text-ink-700">
                      {p.twelveStage}
                    </p>
                  ) : null}
                  {p.twelveSinsal ? (
                    <p className="rounded-lg bg-ink-100 py-1 text-center text-[11px] font-medium text-ink-700">
                      {p.twelveSinsal}
                    </p>
                  ) : null}
                </div>

                {dim ? (
                  <p className="mt-2 text-center text-[11px] font-semibold text-fire">시간 미상</p>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {timeUnknown ? (
        <p className="mt-4 rounded-xl bg-ink-100 px-3 py-2.5 text-[13px] leading-relaxed text-ink-500">
          출생 시각을 모르셔서 정오(12:00)로 가정해 계산했습니다.
          <span className="font-semibold"> 시주는 근거가 없으니 참고만 하세요.</span>
        </p>
      ) : null}

      {summary.trueSolarTimeNote ? (
        <p className="mt-2 px-1 text-[12px] leading-relaxed text-ink-500">
          {summary.trueSolarTimeNote}
        </p>
      ) : null}
    </section>
  );
}
