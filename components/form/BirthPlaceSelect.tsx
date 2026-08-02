'use client';

import { useMemo, useRef, useState } from 'react';

import { CITIES, citiesByRegion } from '@/lib/cities';
import { Label, FieldError, FieldGroup } from '@/components/ui/Field';

/**
 * 출생지 — 검색 + 지역별 목록
 *
 * 진태양시 보정에 쓰는 경도만 필요하다. 목록에 없는 곳을 임의로 서울로 대체하지 않는다 —
 * 시진 경계 근처면 시주가 통째로 달라지기 때문에, 조용한 대체가 가장 위험하다.
 */

export function BirthPlaceSelect({
  value, onChange, errors
}: {
  value: string;
  onChange: (v: string) => void;
  errors: Record<string, string>;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const blurTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const groups = useMemo(() => citiesByRegion(), []);
  const hits = useMemo(() => {
    const q = query.replace(/\s+/g, '');
    if (!q) return null;
    return CITIES.filter((c) => c.name.includes(q));
  }, [query]);

  const pick = (name: string) => {
    onChange(name);
    setQuery('');
    setOpen(false);
  };

  return (
    <FieldGroup>
      <Label hint="진태양시 보정에 사용">출생지</Label>

      <div className="relative">
        <input
          className="field px-3.5 py-3 text-[16px]"
          placeholder="도시 이름 검색"
          value={open ? query : value}
          aria-label="출생지 검색"
          onFocus={() => { setOpen(true); setQuery(''); }}
          onBlur={() => { blurTimer.current = setTimeout(() => setOpen(false), 120); }}
          onChange={(e) => setQuery(e.target.value)}
        />

        {open ? (
          <div
            className="absolute left-0 right-0 top-[calc(100%+6px)] z-20 max-h-[280px] overflow-y-auto rounded-2xl bg-white p-2 shadow-[0_8px_28px_rgb(0_0_0/0.12)]"
            onMouseDown={() => { if (blurTimer.current) clearTimeout(blurTimer.current); }}
          >
            {hits ? (
              hits.length ? (
                hits.map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => pick(c.name)}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-[15px] transition-colors hover:bg-[--color-ink-100]"
                  >
                    <span className="font-medium text-[--color-ink-900]">{c.name}</span>
                    <span className="tnum text-[13px] text-[--color-ink-300]">{c.longitude.toFixed(4)}°</span>
                  </button>
                ))
              ) : (
                <p className="px-3 py-4 text-[14px] text-[--color-ink-500]">
                  목록에 없는 도시입니다. 가까운 도시를 골라 주세요.
                </p>
              )
            ) : (
              groups.map((g) => (
                <div key={g.region} className="mb-1">
                  <p className="px-3 pb-1 pt-2 text-[12px] font-semibold text-[--color-ink-300]">{g.region}</p>
                  {g.cities.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      onClick={() => pick(c.name)}
                      className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-[15px] transition-colors hover:bg-[--color-ink-100] ${
                        c.name === value ? 'bg-[--color-brand-soft]' : ''
                      }`}
                    >
                      <span className={c.name === value ? 'font-semibold text-[--color-brand-dark]' : 'font-medium text-[--color-ink-900]'}>
                        {c.name}
                      </span>
                      <span className="tnum text-[13px] text-[--color-ink-300]">{c.longitude.toFixed(4)}°</span>
                    </button>
                  ))}
                </div>
              ))
            )}
          </div>
        ) : null}
      </div>

      <FieldError message={errors.birthplace} />
    </FieldGroup>
  );
}
