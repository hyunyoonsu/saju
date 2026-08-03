'use client';

import { useState } from 'react';

/**
 * 형충회합 · 공망 · 신살
 *
 * [섞지 않는 것이 이 화면의 핵심]
 *   ① 성립한 관계 — 해석에 그대로 반영되는 것
 *   ② 파·해 — 배열에는 있지만 유파 편차가 있어 summary 집계에서 빠진 것
 *   ③ valid:false (가합·미성립) — **아직 성립하지 않은 것.** 접어 두고, 펼쳐도
 *      "미성립"으로 분명히 구분한다. 성립한 것과 한 줄에 섞으면 사용자가
 *      있는 관계로 읽는다(엔진이 어렵게 살려 낸 구분이다).
 *
 * transformNote(오미합 → 화/토 이설 등)는 본문에 * 를 달고 아래 각주로 모은다.
 */

interface Entry {
  type?: string;
  name?: string;
  alias?: string;
  pair?: string[];
  members?: string[];
  missing?: string[];
  group?: string;
  element?: string;
  centerBranch?: string;
  valid?: boolean;
  complete?: boolean;
  hasCenter?: boolean;
  adjacent?: boolean | null;
  transform?: string;
  transformNote?: string;
  contested?: boolean;
  pillarNames?: string[];
}

/** 한 줄 라벨 만들기 — 관계 종류마다 이름이 붙는 방식이 다르다 */
function labelOf(kind: string, e: Entry): string {
  if (e.pair) return e.pair.join('') + (kind === '천간합' || kind === '천간충' ? kind.slice(2) : kind);
  if (kind === '형') return (e.members ?? []).join('') + ' ' + (e.type ?? '형');
  if (e.members) return (e.members ?? []).join('') + ' ' + (e.type ?? kind);
  return kind;
}

function Row({ kind, e, footnote }: { kind: string; e: Entry; footnote?: number }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="text-[15px] font-semibold text-ink-900">
          {labelOf(kind, e)}
          {e.group ? <span className="ml-1.5 text-[13px] font-medium text-ink-500">{e.group}</span> : null}
          {footnote ? <sup className="ml-0.5 text-brand">*{footnote}</sup> : null}
        </p>
        {e.alias && e.alias !== e.type ? (
          <p className="mt-0.5 text-[12px] text-ink-500">{e.alias}</p>
        ) : null}
        {e.missing?.length ? (
          <p className="mt-0.5 text-[12px] text-ink-500">
            {e.missing.join('·')} 이(가) 들어오면 완성됩니다
          </p>
        ) : null}
      </div>

      {/* 기둥·거리는 오른쪽에 한 줄로 — 세로로 쌓으면 줄 높이가 항목마다 달라져 표가 들쭉날쭉해진다 */}
      <div className="flex shrink-0 items-center gap-1.5">
        {e.pillarNames?.length ? (
          <span className="text-[12px] text-ink-500">{e.pillarNames.join('·')}</span>
        ) : null}
        {/* 기둥이 3개 이상이면 adjacent 가 null 이다 — 그때는 인접 여부를 말할 수 없어 표기하지 않는다 */}
        {e.adjacent === true || e.adjacent === false ? (
          <span className="rounded-md bg-ink-100 px-1.5 py-0.5 text-[11px] font-medium text-ink-500">
            {e.adjacent ? '인접' : '원격'}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function Group({ title, children, note }: { title: string; children: React.ReactNode; note?: string }) {
  return (
    <div className="mt-4 first:mt-0">
      <p className="mb-0.5 text-[13px] font-bold text-ink-500">{title}</p>
      {note ? <p className="mb-1 text-[12px] text-ink-300">{note}</p> : null}
      <div className="divide-y divide-ink-100">{children}</div>
    </div>
  );
}

const BRANCH_KINDS = ['육합', '삼합', '방합', '충', '형'] as const;
const STEM_KINDS = ['천간합', '천간충'] as const;

export function RelationsList({ summary }: { summary: any }) {
  const [showPending, setShowPending] = useState(false);
  const rel = summary?.relations ?? {};
  const counts = rel.summary ?? {};
  const gongmang = rel['공망'];
  const sinsal: { name: string; nature: string; pillar: string; alias?: string }[] = summary?.sinsal ?? [];

  // 각주 수집
  const footnotes: string[] = [];
  const footnoteOf = (e: Entry) => {
    if (!e.transformNote) return undefined;
    const at = footnotes.indexOf(e.transformNote);
    if (at >= 0) return at + 1;
    footnotes.push(e.transformNote);
    return footnotes.length;
  };

  // 성립 / 미성립 분리
  const established: { kind: string; e: Entry }[] = [];
  const pending: { kind: string; e: Entry }[] = [];

  for (const kind of BRANCH_KINDS) {
    for (const e of (rel[kind] ?? []) as Entry[]) {
      (e.valid === false ? pending : established).push({ kind, e });
    }
  }
  for (const kind of STEM_KINDS) {
    for (const e of (rel[kind] ?? []) as Entry[]) established.push({ kind, e });
  }

  // 파·해 — 배열에는 있으나 집계에서 빠진 것
  const excluded: { kind: string; e: Entry }[] = [];
  for (const kind of ['파', '해'] as const) {
    for (const e of (rel[kind] ?? []) as Entry[]) excluded.push({ kind, e });
  }

  return (
    <section className="card">
      <h2 className="mb-3 text-[17px] font-bold text-ink-900">관계 (형충회합)</h2>

      {/* 요약 */}
      <div className="mb-4 grid grid-cols-4 gap-2">
        {(['합', '충', '형', '공망'] as const).map((k) => (
          <div key={k} className="rounded-xl bg-ink-100 py-2.5 text-center">
            <p className="text-[12px] text-ink-500">{k}</p>
            <p className="tnum text-[19px] font-bold text-ink-900">{counts[k] ?? 0}</p>
          </div>
        ))}
      </div>

      {established.length ? (
        <Group title="성립한 관계">
          {established.map(({ kind, e }, i) => (
            <Row key={`${kind}-${i}`} kind={kind} e={e} footnote={footnoteOf(e)} />
          ))}
        </Group>
      ) : (
        <p className="py-2 text-[14px] text-ink-500">성립한 형충회합이 없습니다.</p>
      )}

      {excluded.length ? (
        <Group title="파 · 해" note="유파에 따라 견해가 갈려 위 집계에서는 빼고 셉니다">
          {excluded.map(({ kind, e }, i) => (
            <Row key={`${kind}-${i}`} kind={kind} e={e} />
          ))}
        </Group>
      ) : null}

      {/* 공망 */}
      {gongmang ? (
        <Group title="공망">
          <div className="flex items-center justify-between gap-3 py-2.5">
            <p className="text-[15px] font-semibold text-ink-900">
              {(gongmang['글자'] ?? []).join('·')}
              <span className="ml-2 text-[13px] font-normal text-ink-500">{gongmang['순']}</span>
            </p>
            <span className="shrink-0 text-[12px] text-ink-500">
              {gongmang['해당기둥']?.length ? gongmang['해당기둥'].join('·') : '해당 기둥 없음'}
            </span>
          </div>
        </Group>
      ) : null}

      {/* 미성립 — 접어 둔다 */}
      {pending.length ? (
        <div className="mt-4 rounded-2xl bg-ink-50 p-3">
          <button
            type="button"
            onClick={() => setShowPending((v) => !v)}
            className="flex w-full items-center justify-between rounded-xl px-1 py-1 text-left transition-colors hover:bg-ink-100"
            aria-expanded={showPending}
          >
            <span className="text-[13px] font-bold text-ink-500">
              아직 성립하지 않은 조합 {pending.length}개
            </span>
            <span className="text-[13px] text-ink-500">{showPending ? '접기' : '보기'}</span>
          </button>

          {showPending ? (
            <>
              <p className="mt-1 px-1 text-[12px] leading-relaxed text-ink-500">
                지금 원국에서는 <span className="font-semibold">성립하지 않은</span> 관계입니다.
                해석에 합으로 반영되지 않으며, 빠진 글자가 대운·세운에 들어올 때의 참고용입니다.
              </p>
              <div className="mt-1 divide-y divide-ink-100">
                {pending.map(({ kind, e }, i) => (
                  <Row key={`p-${kind}-${i}`} kind={kind} e={e} footnote={footnoteOf(e)} />
                ))}
              </div>
            </>
          ) : null}
        </div>
      ) : null}

      {/* 신살 */}
      {sinsal.length ? (
        <Group title="십이신살">
          {/* 칩 안에서 이름과 기둥이 붙어 읽히지 않게 기둥은 옅은 알약으로 분리한다 */}
          <div className="flex flex-wrap gap-1.5 pt-2">
            {sinsal.map((s, i) => (
              <span
                key={i}
                className={`inline-flex items-center gap-1.5 rounded-lg py-1.5 pl-2.5 pr-1.5 text-[13px] font-medium ${
                  s.nature === '길' ? 'bg-brand-soft text-brand-dark' : 'bg-ink-100 text-ink-700'
                }`}
              >
                <span>
                  {s.name}
                  {s.alias ? <span className="font-normal opacity-70"> {s.alias}</span> : null}
                </span>
                <span className="rounded bg-white/70 px-1.5 py-0.5 text-[11px] font-normal text-ink-500">
                  {s.pillar}
                </span>
              </span>
            ))}
          </div>
        </Group>
      ) : null}

      {/* 각주 */}
      {footnotes.length ? (
        <div className="mt-4 space-y-1 rounded-xl bg-ink-100 px-3 py-2.5">
          {footnotes.map((n, i) => (
            <p key={i} className="text-[12px] leading-relaxed text-ink-500">
              <span className="font-semibold text-brand">*{i + 1}</span> {n}
            </p>
          ))}
        </div>
      ) : null}
    </section>
  );
}
