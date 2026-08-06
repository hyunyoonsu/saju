'use client';

import { useState } from 'react';
import ReactMarkdown from 'react-markdown';

/**
 * 해석문을 `### N. 제목` 으로 잘라 1번은 펼쳐 두고 2~9번은 접어 둔다.
 *
 * [왜 1번만 펼치는가]
 *   1번(총평)은 용어 없이 읽히는 자리라 누구나 바로 읽을 수 있다. 2~9번은 아홉
 *   항목이 모두 길어져서(프롬프트 "출력 구성") 전부 펼쳐 두면 스크롤이 끝나지
 *   않는다. 접혀 있어도 제목이 목차처럼 보이므로 필요한 항목만 골라 열 수 있다.
 *
 * [형식 의존을 여기 한 곳에 가둔다]
 *   프롬프트가 `### N. 제목` 형식을 보장하지만 LLM 출력이라 절대적이지 않다.
 *   그래서 파싱은 이 파일에서만 하고, **자르지 못하면 전문을 그대로 렌더한다.**
 *   화면이 비어 보이는 실패는 만들지 않는다 — 접기가 안 될 뿐 글은 다 보인다.
 *
 * [스트리밍 중에는 쓰지 않는다]
 *   완성된 텍스트만 받는다. 생성 중 화면은 ResultBody 의 배너가 맡는다.
 */

type Section = { no: number; title: string; body: string };

/** `### 1. 총평` 형식의 제목 줄 — 번호와 마침표까지 있어야 항목으로 인정한다 */
const HEADING = /^###\s+(\d+)\.\s*(.+?)\s*$/;

export function splitSections(md: string): Section[] {
  const lines = md.split('\n');
  const out: Section[] = [];
  let cur: Section | null = null;
  let buf: string[] = [];

  const flush = () => {
    if (cur) out.push({ ...cur, body: buf.join('\n').trim() });
    buf = [];
  };

  for (const line of lines) {
    const m = HEADING.exec(line);
    if (m) {
      flush();
      cur = { no: Number(m[1]), title: m[2], body: '' };
    } else if (cur) {
      buf.push(line);
    }
    // 첫 제목 이전의 머리말은 버린다 — 프롬프트가 그런 글을 쓰지 말라고 지시한다
  }
  flush();

  return out;
}

export function InterpretSections({ text }: { text: string }) {
  const sections = splitSections(text);

  // 자르지 못했으면(형식 이탈) 전문을 그대로 보여 준다
  if (sections.length < 2) {
    return (
      <div className="prose-saju text-[15px]">
        <ReactMarkdown>{text}</ReactMarkdown>
      </div>
    );
  }

  const [first, ...rest] = sections;

  return (
    <div>
      {/* 1번 총평 — 항상 펼쳐 둔다 */}
      <div className="prose-saju text-[15px]">
        <ReactMarkdown>{`### ${first.no}. ${first.title}\n\n${first.body}`}</ReactMarkdown>
      </div>

      <div className="mt-4 space-y-2">
        {rest.map((s) => (
          <SectionToggle key={s.no} section={s} />
        ))}
      </div>
    </div>
  );
}

function SectionToggle({ section }: { section: Section }) {
  const [open, setOpen] = useState(false);
  const panelId = `interpret-section-${section.no}`;

  return (
    <section className="overflow-hidden rounded-2xl bg-ink-50">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-ink-100"
      >
        <span className="min-w-0 text-[15px] font-bold text-ink-900">
          <span className="tnum mr-1.5 text-ink-300">{section.no}.</span>
          {section.title}
        </span>

        {/* 화살표 — 선 색을 따로 쓰지 않고 회색 글자색을 그대로 쓴다(DetailToggle 과 동일) */}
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
        <div id={panelId} className="px-4 pb-4">
          {/* 제목은 버튼이 이미 보여 주므로 본문만 렌더한다 */}
          <div className="prose-saju text-[15px]">
            <ReactMarkdown>{section.body}</ReactMarkdown>
          </div>
        </div>
      ) : null}
    </section>
  );
}
