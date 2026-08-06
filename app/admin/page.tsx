'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';

/**
 * 관리자 화면 — 저장된 결과 목록 · 내려받기
 *
 * [키는 URL 이나 화면 입력으로 받는다]
 *   ?key=... 로 들어오면 바로 조회한다. 없으면 입력란을 보여 준다.
 *   키를 localStorage 에 넣지 않는다 — 공용 PC 에서 다음 사람이 열 수 있다.
 *   대신 브라우저 주소창에 남는 것은 감수한다(북마크로 쓰기 편하다).
 *
 * [이 화면은 개인정보를 그대로 보여 준다]
 *   이름·생년월일·출생지가 표에 나온다. 화면 공유·스크린샷에 주의할 것.
 */

interface Item {
  id: string;
  name: string | null;
  birthplace: string | null;
  date: string | null;
  time: string | null;
  gender: string | null;
  sajuString: string | null;
  timeUnknown: boolean;
  hasInterpretation: boolean;
  savedAt: string;
}

export default function AdminPage() {
  const [key, setKey] = useState('');
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async (k: string) => {
    if (!k) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/admin/results?key=${encodeURIComponent(k)}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data?.message || `조회 실패 (HTTP ${res.status})`);
        setItems(null);
      } else {
        setItems(data.results);
      }
    } catch {
      setError('서버에 연결할 수 없습니다.');
    } finally {
      setLoading(false);
    }
  }, []);

  // ?key=... 로 들어오면 바로 조회
  useEffect(() => {
    const k = new URLSearchParams(window.location.search).get('key');
    if (k) { setKey(k); load(k); }
  }, [load]);

  const fmt = (iso: string) => {
    if (!iso) return '';
    const d = new Date(iso);
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear() % 100}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  };

  return (
    <main>
      <header className="mb-5 px-1">
        <Link href="/" className="text-[13px] font-medium text-ink-500 transition-colors hover:text-ink-900">
          ← 계산 화면으로
        </Link>
        <h1 className="mt-2 text-[24px] font-bold text-ink-900">저장된 결과</h1>
        <p className="mt-1 text-[14px] text-ink-500">
          이 화면은 이름·생년월일을 그대로 보여 줍니다. 공유에 주의하세요.
        </p>
      </header>

      {items === null ? (
        <section className="card">
          <label className="mb-2 block text-[15px] font-semibold text-ink-900">관리자 키</label>
          <input
            className="field px-3.5 py-3 text-[16px]"
            type="password"
            value={key}
            placeholder="ADMIN_KEY 값"
            onChange={(e) => setKey(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') load(key); }}
          />
          {error ? <p className="mt-2 text-[13px] font-medium text-fire">{error}</p> : null}
          <button
            type="button"
            onClick={() => load(key)}
            disabled={!key || loading}
            className="btn-primary mt-4 w-full py-3.5 text-[16px]"
          >
            {loading ? '조회 중…' : '목록 보기'}
          </button>
          <p className="mt-3 text-[13px] leading-relaxed text-ink-500">
            서버 환경변수 <span className="font-semibold">ADMIN_KEY</span> 에 설정한 값입니다.
            설정하지 않으면 이 기능은 동작하지 않습니다.
          </p>
        </section>
      ) : (
        <>
          <section className="card mb-3">
            <div className="flex items-center justify-between">
              <p className="text-[15px] font-semibold text-ink-900">
                총 <span className="tnum">{items.length}</span>건
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => load(key)}
                  className="chip px-3 py-2 text-[13px]"
                >
                  새로고침
                </button>
                <a
                  href={`/api/admin/export?key=${encodeURIComponent(key)}&format=summary`}
                  className="chip px-3.5 py-2 text-[13px]"
                >
                  축약본 JSON
                </a>
                <a
                  href={`/api/admin/export?key=${encodeURIComponent(key)}&format=interpretation`}
                  className="btn-primary px-3.5 py-2 text-[13px]"
                >
                  해석문 JSON
                </a>
              </div>
            </div>
            <p className="mt-2 text-[12px] leading-relaxed text-ink-500">
              내려받기는 <b className="font-semibold text-ink-700">두 파일로 나뉩니다</b> —
              축약본은 계산 지표, 해석문은 화면에 보이는 글 그대로를 아홉 항목으로 나눠
              담습니다. <b className="font-semibold text-ink-700">내려받기는 과금되지 않습니다</b>
              (저장된 파일을 읽을 뿐입니다).
            </p>
          </section>

          {items.length === 0 ? (
            <section className="card">
              <p className="text-[14px] text-ink-500">아직 저장된 결과가 없습니다.</p>
            </section>
          ) : (
            <section className="card">
              <div className="divide-y divide-ink-100">
                {items.map((it) => (
                  <div key={it.id} className="flex items-center justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="truncate text-[15px] font-semibold text-ink-900">
                        {it.name || '(이름 없음)'}
                        {it.sajuString ? (
                          <span className="ml-2 text-[13px] font-normal text-ink-500">{it.sajuString}</span>
                        ) : null}
                      </p>
                      <p className="tnum mt-0.5 text-[12px] text-ink-500">
                        {it.date} {it.timeUnknown ? '시각 미상' : it.time}
                        {it.gender ? ` · ${it.gender === 'F' ? '여' : '남'}` : ''}
                        {it.birthplace ? ` · ${it.birthplace}` : ''}
                      </p>
                      <p className="tnum mt-0.5 text-[11px] text-ink-300">{fmt(it.savedAt)} · {it.id}</p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <span
                        className={`rounded-md px-1.5 py-0.5 text-[11px] font-medium ${
                          it.hasInterpretation ? 'bg-brand-soft text-brand-dark' : 'bg-ink-100 text-ink-500'
                        }`}
                      >
                        {it.hasInterpretation ? '해석 있음' : '해석 없음'}
                      </span>
                      <Link
                        href={`/result/${it.id}`}
                        className="chip px-2.5 py-1.5 text-[12px]"
                      >
                        열기
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}
