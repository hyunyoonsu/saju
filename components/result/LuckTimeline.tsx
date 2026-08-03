'use client';

/**
 * 대운 타임라인
 *
 * 날짜는 축약본의 `dates` 를 그대로 쓴다. 대운 전환은 **생일에** 일어나므로
 * 달력 연도로 바꿔 쓰면 한 해씩 어긋난다 — 여기서 연도만 뽑아 쓰지 말 것.
 *
 * 흐름 자체를 "좋다/나쁘다"로 표시하지 않는다. 대운 천간은 월간에서 한 칸씩
 * 연속하므로 십신 순환은 어떤 사주든 같고, 사람마다 다른 것은 어느 구간을
 * 언제 지나가느냐뿐이다.
 */

interface Cycle {
  range: string;
  dates: string;
  ganji: string;
  tenGod?: string;
}

export function LuckTimeline({ summary }: { summary: any }) {
  const luck = summary?.luck ?? {};
  const cycles: Cycle[] = luck.cycles ?? [];
  const current = luck.current;

  // 현재 대운 판별 — 날짜 범위 문자열이 같은 것을 현재로 본다(연도 재계산 금지)
  const currentDates: string | undefined = current?.dates;

  return (
    <section className="card">
      <div className="mb-1 flex items-baseline justify-between">
        <h2 className="text-[17px] font-bold text-ink-900">대운</h2>
        <span className="text-[13px] text-ink-500">
          {luck.direction} · {luck.startAge}세 시작
        </span>
      </div>
      <p className="mb-4 text-[13px] text-ink-500">
        만 {luck.currentAge}세 · 10년 단위 흐름입니다
      </p>

      {current ? (
        <div className="mb-4 rounded-2xl bg-brand-soft p-4">
          <p className="text-[12px] font-semibold text-brand-dark">현재 대운</p>
          <div className="mt-1 flex items-baseline gap-2">
            <span className="text-[22px] font-bold leading-none text-ink-900">{current.ganji}</span>
            {current.tenGod ? (
              <span className="rounded-md bg-white/70 px-1.5 py-0.5 text-[13px] font-semibold text-brand-dark">
                {current.tenGod}
              </span>
            ) : null}
          </div>
          <p className="tnum mt-1.5 text-[13px] text-ink-500">
            {current.range} · {current.dates}
          </p>
        </div>
      ) : null}

      {/*
        한 줄을 고정폭 그리드로 잡는다. flex + 개별 width 로 두면 간지가 두 글자/세 글자일 때
        뒤 칸이 밀려 세로줄이 어긋난다. 날짜는 폰에서도 지우지 않고 오른쪽 정렬로 남긴다 —
        "언제"가 이 표에서 가장 궁금한 정보다.
      */}
      <div className="space-y-1">
        {cycles.map((c, i) => {
          const isCurrent = !!currentDates && c.dates === currentDates;
          return (
            <div
              key={i}
              className={`grid grid-cols-[8px_54px_40px_1fr] items-center gap-2 rounded-xl px-2.5 py-2.5 ${
                isCurrent ? 'bg-brand-soft' : 'bg-ink-50'
              }`}
            >
              {/* 진행 표시 — 선 없이 점의 채움으로만 */}
              <span
                className={`h-2 w-2 rounded-full ${isCurrent ? 'bg-brand' : 'bg-ink-300'}`}
              />
              <span
                className={`tnum text-[13px] ${
                  isCurrent ? 'font-bold text-brand-dark' : 'font-medium text-ink-500'
                }`}
              >
                {c.range}
              </span>
              <span
                className={`text-[15px] ${
                  isCurrent ? 'font-bold text-ink-900' : 'font-semibold text-ink-700'
                }`}
              >
                {c.ganji}
              </span>
              <span className="flex min-w-0 items-baseline justify-end gap-2">
                {c.tenGod ? (
                  <span className="shrink-0 text-[12px] text-ink-500">{c.tenGod}</span>
                ) : null}
                <span className="tnum truncate text-[11px] text-ink-300">{c.dates}</span>
              </span>
            </div>
          );
        })}
      </div>

      <p className="mt-3 px-1 text-[12px] leading-relaxed text-ink-500">
        대운 전환은 생일 기준이라 날짜 범위로 표시했습니다. 십신 순환 자체는 모든 사주가
        같은 순서를 따르며, 사람마다 다른 것은 어느 구간을 언제 지나는지입니다.
      </p>
    </section>
  );
}
