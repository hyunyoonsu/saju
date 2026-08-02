'use client';

import { Label, FieldError, FieldGroup, Check } from '@/components/ui/Field';

/**
 * 출생 시각 + "시간 모름"
 *
 * 시각을 모르면 입력을 **비활성화**하고, 시주가 근거 없다는 사실을 그 자리에서 알린다.
 * 엔진은 시각이 없으면 12시(오시)로 채우는데 — 결과가 그럴듯하게 나오기 때문에
 * 안내가 없으면 사용자가 시주까지 사실로 믿는다.
 */

export interface TimeValue {
  hour: string;
  minute: string;
  timeUnknown: boolean;
}

export function BirthTimeInput({
  value, onChange, errors
}: {
  value: TimeValue;
  onChange: (v: TimeValue) => void;
  errors: Record<string, string>;
}) {
  const set = <K extends keyof TimeValue>(k: K, v: TimeValue[K]) => onChange({ ...value, [k]: v });
  const digits = (raw: string, max: number) => raw.replace(/[^0-9]/g, '').slice(0, max);
  const off = value.timeUnknown;

  return (
    <FieldGroup>
      <Label hint="24시간제">출생 시각</Label>
      <div className="grid grid-cols-2 gap-2">
        <input
          className="field tnum px-3 py-3 text-center text-[16px]"
          inputMode="numeric"
          placeholder="14"
          aria-label="시"
          disabled={off}
          value={off ? '' : value.hour}
          onChange={(e) => set('hour', digits(e.target.value, 2))}
        />
        <input
          className="field tnum px-3 py-3 text-center text-[16px]"
          inputMode="numeric"
          placeholder="30"
          aria-label="분"
          disabled={off}
          value={off ? '' : value.minute}
          onChange={(e) => set('minute', digits(e.target.value, 2))}
        />
      </div>

      <div className="mt-2">
        <Check
          checked={off}
          onChange={(v) => set('timeUnknown', v)}
          label="시간 모름"
          description="시주(시간 기둥)는 참고용으로만 표시됩니다"
        />
      </div>

      {off ? (
        <p className="mt-1 rounded-xl bg-[--color-ink-100] px-3 py-2.5 text-[13px] leading-relaxed text-[--color-ink-500]">
          시각을 모르면 정오(12:00)로 가정해 계산합니다. 시주와 시주가 관여하는 지표
          (지장간·십이운성·신살 일부)는 <span className="font-semibold">근거가 없으니</span> 참고만 하세요.
          자정 무렵 출생이면 일주도 달라질 수 있습니다.
        </p>
      ) : null}

      <FieldError message={errors.hour || errors.minute} />
    </FieldGroup>
  );
}
