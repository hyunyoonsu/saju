'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { BirthDateInput, type DateValue } from '@/components/form/BirthDateInput';
import { BirthTimeInput, type TimeValue } from '@/components/form/BirthTimeInput';
import { BirthPlaceSelect } from '@/components/form/BirthPlaceSelect';
import { GenderSelect } from '@/components/form/GenderSelect';
import { Label, FieldError, FieldGroup, Check } from '@/components/ui/Field';
import { DEFAULT_CITY } from '@/lib/cities';

/**
 * 입력 폼
 *
 * 필드 구성은 엔진 입력 시그니처와 1:1 이다. 화면에만 있는 필드나
 * 엔진이 못 받는 값을 만들지 않는다 — 폼과 엔진 사이에 변환 규칙이 늘어나면
 * 웹 결과와 CLI 결과가 갈라진다.
 *
 * 고급 옵션은 접어 둔다. 대부분의 사용자는 진태양시·야자시를 모르고,
 * 기본값이 곧 기존 CLI 의 기본값이라 손대지 않는 것이 정답이다.
 */

const YEAR_RANGE = { min: 1900, max: 2100 };       // 절기 데이터 범위 (서버가 최종 검증)
const LUNAR_YEAR_RANGE = { min: 1900, max: 2050 };

export default function Home() {
  const router = useRouter();

  const [name, setName] = useState('');
  const [date, setDate] = useState<DateValue>({
    calendar: 'solar', year: '', month: '', day: '', isLeapMonth: false
  });
  const [time, setTime] = useState<TimeValue>({ hour: '', minute: '', timeUnknown: false });
  const [gender, setGender] = useState<'M' | 'F' | null>(null);
  const [birthplace, setBirthplace] = useState(DEFAULT_CITY);

  // 고급 옵션 — 기본값은 엔진 기본값과 동일(= 아무것도 보내지 않는다)
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [useTrueSolarTime, setUseTrueSolarTime] = useState(true);
  const [useEquationOfTime, setUseEquationOfTime] = useState(true);
  const [nightZi, setNightZi] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState('');

  const yearRange = date.calendar === 'lunar' ? LUNAR_YEAR_RANGE : YEAR_RANGE;

  const canSubmit =
    !!date.year && !!date.month && !!date.day && !!gender &&
    (time.timeUnknown || !!time.hour) && !submitting;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});
    setServerError('');
    setSubmitting(true);

    try {
      const res = await fetch('/api/saju', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          calendar: date.calendar,
          year: Number(date.year),
          month: Number(date.month),
          day: Number(date.day),
          isLeapMonth: date.isLeapMonth,
          hour: time.timeUnknown ? null : Number(time.hour),
          minute: time.timeUnknown ? null : Number(time.minute || 0),
          timeUnknown: time.timeUnknown,
          gender,
          birthplace,
          // 고급 옵션은 기본값과 다를 때만 보낸다
          ...(nightZi ? { dayBoundary: 'zi' as const } : {}),
          ...(useTrueSolarTime ? {} : { useTrueSolarTime: false }),
          ...(useEquationOfTime ? {} : { useEquationOfTime: false })
        })
      });

      const data = await res.json();

      if (!res.ok) {
        if (Array.isArray(data?.errors)) {
          const map: Record<string, string> = {};
          for (const e of data.errors) map[e.field] = e.message;
          setErrors(map);
        }
        setServerError(data?.message || '계산에 실패했습니다.');
        setSubmitting(false);
        return;
      }

      router.push(`/result/${data.id}`);
    } catch {
      setServerError('서버에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.');
      setSubmitting(false);
    }
  }

  return (
    <main>
      <header className="mb-7 px-1">
        <h1 className="text-[26px] font-bold leading-tight text-[--color-ink-900]">사주 계산</h1>
        <p className="mt-1.5 text-[15px] leading-relaxed text-[--color-ink-500]">
          생년월일시로 사주팔자와 형충회합·대운을 계산하고,
          <br />그 결과를 근거로 해석을 만들어 드립니다.
        </p>
      </header>

      <form onSubmit={submit} className="card">
        <FieldGroup>
          <Label hint="결과 저장용">이름</Label>
          <input
            className="field px-3.5 py-3 text-[16px]"
            placeholder="홍길동"
            value={name}
            maxLength={50}
            onChange={(e) => setName(e.target.value)}
          />
          <p className="mt-1.5 text-[13px] text-[--color-ink-500]">
            해석에는 쓰이지 않고, 해석을 만들 때 외부로 전송되지도 않습니다.
          </p>
        </FieldGroup>

        <BirthDateInput value={date} onChange={setDate} errors={errors} yearRange={yearRange} />
        <BirthTimeInput value={time} onChange={setTime} errors={errors} />
        <GenderSelect value={gender} onChange={setGender} errors={errors} />
        <BirthPlaceSelect value={birthplace} onChange={setBirthplace} errors={errors} />

        {/* ── 고급 옵션 ── */}
        <div className="mb-6 rounded-2xl bg-[--color-ink-50] p-3">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="flex w-full items-center justify-between rounded-xl px-1 py-1.5 text-left transition-colors hover:bg-[--color-ink-100]"
            aria-expanded={showAdvanced}
          >
            <span className="text-[14px] font-semibold text-[--color-ink-700]">고급 옵션</span>
            <span className="text-[13px] text-[--color-ink-500]">
              {showAdvanced ? '접기' : '기본값 사용 중'}
            </span>
          </button>

          {showAdvanced ? (
            <div className="mt-2">
              <Check
                checked={useTrueSolarTime}
                onChange={setUseTrueSolarTime}
                label="진태양시 보정"
                description="출생지 경도로 실제 태양시를 맞춥니다 (권장)"
              />
              <Check
                checked={useEquationOfTime}
                onChange={setUseEquationOfTime}
                label="균시차 적용"
                description="지구 공전 궤도에 따른 오차를 보정합니다 (권장)"
              />
              <Check
                checked={nightZi}
                onChange={setNightZi}
                label="야자시 적용"
                description="23시 이후를 다음 날로 봅니다. 기본은 조자시(자정 기준)"
              />
              <p className="mt-2 px-1 text-[13px] leading-relaxed text-[--color-ink-500]">
                무엇인지 모르시면 그대로 두세요. 기본값이 가장 널리 쓰이는 설정입니다.
              </p>
            </div>
          ) : null}
        </div>

        <FieldError message={serverError} />

        <button type="submit" disabled={!canSubmit} className="btn-primary mt-1 w-full py-4 text-[16px]">
          {submitting ? '계산 중…' : '사주 보기'}
        </button>
      </form>

      <p className="mt-5 px-2 text-[13px] leading-relaxed text-[--color-ink-500]">
        계산은 이 서버 안에서 이뤄지고, 해석 단계에서만 계산된 지표가 OpenAI 로 전송됩니다.
        이름은 전송되지 않습니다.
      </p>
    </main>
  );
}
