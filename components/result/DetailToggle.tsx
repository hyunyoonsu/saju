'use client';

import { useState } from 'react';

/**
 * 상세 지표 접기/펼치기 — 관계(형충회합)·대운 박스를 감싼다
 *
 * [왜 접어 두는가]
 *   사주팔자와 오행 분포는 누구나 바로 읽을 수 있지만, 형충회합과 대운 표는
 *   명리 용어와 숫자가 빽빽해서 처음 보는 사람에게는 벽처럼 느껴진다.
 *   기본값으로 접어 두면 **팔자 → 오행 → 해석** 이 먼저 눈에 들어오고,
 *   근거를 확인하고 싶은 사람만 펼쳐 보게 된다.
 *
 * [지표를 지우는 것이 아니다]
 *   README 의 "화면 ⊇ 축약본" 불변식은 그대로다 — 해석이 인용하는 근거는
 *   여전히 **화면에 있다.** 접혀 있을 뿐이고 클릭 한 번으로 전부 보인다.
 *
 * [펼칠 때 네트워크 요청이 없다]
 *   children 은 서버에서 이미 만들어져 넘어온 것이라, 여는 순간 바로 그려진다.
 */

export function DetailToggle({
  children,
  summaryLabel
}: {
  children: React.ReactNode;
  /** 접혀 있을 때 안에 무엇이 있는지 알려 주는 한 줄 */
  summaryLabel: string;
}) {
  const [open, setOpen] = useState(false);

  return (
    <section>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="detail-panel"
        className="card flex w-full items-center justify-between gap-3 text-left transition-colors hover:bg-ink-50"
      >
        <span className="min-w-0">
          <span className="block text-[16px] font-bold text-ink-900">
            {open ? '상세 지표' : '상세 지표 보기'}
          </span>
          <span className="mt-0.5 block truncate text-[13px] text-ink-500">{summaryLabel}</span>
        </span>

        {/* 화살표 — 선 색을 따로 쓰지 않고 회색 글자색을 그대로 쓴다 */}
        <span
          aria-hidden
          className={`shrink-0 text-ink-300 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        >
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
            <path
              d="M5.5 8L10 12.5L14.5 8"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </button>

      {open ? (
        <div id="detail-panel" className="mt-3 space-y-3">
          {children}

          <button
            type="button"
            onClick={() => setOpen(false)}
            className="chip w-full py-3 text-[14px]"
          >
            상세 지표 접기
          </button>
        </div>
      ) : null}
    </section>
  );
}
