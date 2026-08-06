import Link from 'next/link';
import { notFound } from 'next/navigation';

import { loadResult, loadInterpretation } from '@/lib/storage';
import { PaljaTable } from '@/components/result/PaljaTable';
import { FiveElements } from '@/components/result/FiveElements';
import { RelationsList } from '@/components/result/RelationsList';
import { LuckTimeline } from '@/components/result/LuckTimeline';
import { DetailToggle } from '@/components/result/DetailToggle';
import { ResultBody } from '@/components/result/ResultBody';

/**
 * 결과 화면
 *
 * [로딩 순서가 이 화면의 설계다]
 *   계산 결과(팔자·오행·관계·대운)는 **서버에서 이미 읽어** 첫 페인트에 다 들어간다.
 *   해석만 클라이언트에서 채운다. 전체를 로딩 화면으로 막지 않는다 —
 *   생성 중에는 지표 **위**에 배너가 뜰 뿐이고 지표는 그대로 읽을 수 있다.
 *   지표 카드는 여기(서버)에서 만들어 ResultBody 에 children 으로 넘긴다.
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

  // 접혀 있을 때도 안에 무엇이 있는지 알 수 있게 요약 한 줄을 만든다.
  // "펼쳐 보기 전까지 무엇이 숨어 있는지 모르는" 상태를 만들지 않는다.
  const c = summary.relations.summary;
  const relCount = (c['합'] ?? 0) + (c['충'] ?? 0) + (c['형'] ?? 0) + (c['공망'] ?? 0);
  const detailLabel =
    `형충회합 ${relCount}건 · 대운 ${summary.luck.cycles.length}구간` +
    (summary.luck.current ? ` (현재 ${summary.luck.current.ganji})` : '');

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

      {/*
        사주팔자·오행 분포는 항상 보여 주고, 관계·대운은 접어 둔다.
        용어와 숫자가 빽빽한 표가 먼저 나오면 처음 보는 사람이 벽을 느낀다.
        지표를 없앤 것이 아니라 접은 것이므로 "화면 ⊇ 축약본" 불변식은 그대로다.
      */}
      <ResultBody id={id} initialText={saved}>
        <PaljaTable summary={summary} />
        <FiveElements summary={summary} />

        <DetailToggle summaryLabel={detailLabel}>
          <RelationsList summary={summary} />
          <LuckTimeline summary={summary} />
        </DetailToggle>
      </ResultBody>

      <p className="mt-5 px-2 text-[12px] leading-relaxed text-ink-500">
        이 링크를 알고 있으면 결과를 다시 볼 수 있습니다. 계산 결과와 해석은 서버에 저장됩니다.
      </p>
    </main>
  );
}
