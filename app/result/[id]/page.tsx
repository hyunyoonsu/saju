import Link from 'next/link';
import { notFound } from 'next/navigation';

import { loadResult, loadInterpretation } from '@/lib/storage';
import { PaljaTable } from '@/components/result/PaljaTable';
import { FiveElements } from '@/components/result/FiveElements';
import { RelationsList } from '@/components/result/RelationsList';
import { LuckTimeline } from '@/components/result/LuckTimeline';
import { Interpretation } from '@/components/result/Interpretation';

/**
 * 결과 화면
 *
 * [로딩 순서가 이 화면의 설계다]
 *   계산 결과(팔자·오행·관계·대운)는 **서버에서 이미 읽어** 첫 페인트에 다 들어간다.
 *   해석만 클라이언트에서 스트리밍으로 채운다. 전체를 로딩 화면으로 막지 않는다.
 *
 * [렌더링 근거]
 *   축약본(result/)만 쓴다. result_original 의 감사용 필드는 화면에 올리지 않는다 —
 *   사용자가 보는 근거와 LLM 이 해석한 근거가 같아야 한다(README 불변식).
 */

export const dynamic = 'force-dynamic';   // 파일을 매번 읽는다 (결과가 계속 추가된다)

export default async function ResultPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const summary = loadResult(id);
  if (!summary) notFound();

  // 이미 만들어 둔 해석이 있으면 서버에서 같이 내려보낸다 → GPT 재호출 없음
  const saved = loadInterpretation(id);

  const input = summary.input ?? {};
  const meta = summary.meta ?? {};
  const dateLabel =
    `${input.calendar === 'lunar' ? '음력' : '양력'} ${input.date ?? ''}` +
    (input.isLeapMonth ? ' (윤달)' : '') +
    ` · ${input.time ?? ''}`;

  return (
    <main>
      <header className="mb-5 px-1">
        <Link
          href="/"
          className="inline-block text-[13px] font-medium text-ink-500 transition-colors hover:text-ink-900"
        >
          ← 다시 계산하기
        </Link>

        <h1 className="mt-2 text-[24px] font-bold leading-tight text-ink-900">
          {meta.name ? `${meta.name} 님의 사주` : '사주 결과'}
        </h1>
        <p className="tnum mt-1 text-[14px] text-ink-500">
          {dateLabel}
          {meta.birthplace ? ` · ${meta.birthplace}` : ''}
          {input.gender ? ` · ${input.gender === 'F' ? '여성' : '남성'}` : ''}
        </p>
        {summary.solarTerm ? (
          <p className="mt-0.5 text-[13px] text-ink-300">
            사주 연도 {summary.solarTerm.sajuYear} · 월지 판정 절기 {summary.solarTerm.term}
          </p>
        ) : null}
      </header>

      <div className="space-y-3">
        <PaljaTable summary={summary} />
        <FiveElements summary={summary} />
        <RelationsList summary={summary} />
        <LuckTimeline summary={summary} />
        <Interpretation id={id} initialText={saved} />
      </div>

      <p className="mt-5 px-2 text-[12px] leading-relaxed text-ink-500">
        이 링크를 알고 있으면 결과를 다시 볼 수 있습니다. 계산 결과와 해석은 서버에 저장됩니다.
      </p>
    </main>
  );
}
