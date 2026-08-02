'use client';

import { Label, FieldError, FieldGroup, ChipGroup, Check } from '@/components/ui/Field';

/**
 * 생년월일 + 양력/음력 + 윤달
 *
 * 윤달 체크박스는 **음력을 골랐을 때만** 나온다. 양력에 윤달 개념이 없는데
 * 칸이 보이면 사용자가 뭔가 놓친 줄 알고 헤맨다.
 * 입력은 type="number" 대신 inputMode 를 쓴다 — 모바일에서 숫자 키패드는 뜨고,
 * 스크롤로 값이 바뀌는 number 의 사고는 막는다.
 */

export interface DateValue {
  calendar: 'solar' | 'lunar';
  year: string;
  month: string;
  day: string;
  isLeapMonth: boolean;
}

export function BirthDateInput({
  value, onChange, errors, yearRange
}: {
  value: DateValue;
  onChange: (v: DateValue) => void;
  errors: Record<string, string>;
  yearRange: { min: number; max: number };
}) {
  const set = <K extends keyof DateValue>(k: K, v: DateValue[K]) => onChange({ ...value, [k]: v });

  const digits = (raw: string, max: number) => raw.replace(/[^0-9]/g, '').slice(0, max);

  return (
    <>
      <FieldGroup>
        <Label>양력 · 음력</Label>
        <ChipGroup
          ariaLabel="달력 종류"
          value={value.calendar}
          options={[
            { value: 'solar', label: '양력' },
            { value: 'lunar', label: '음력' }
          ]}
          onChange={(c) => onChange({ ...value, calendar: c, isLeapMonth: c === 'solar' ? false : value.isLeapMonth })}
        />
        {value.calendar === 'lunar' ? (
          <div className="mt-2">
            <Check
              checked={value.isLeapMonth}
              onChange={(v) => set('isLeapMonth', v)}
              label="윤달"
              description="윤달로 태어난 경우에만 선택하세요"
            />
          </div>
        ) : null}
      </FieldGroup>

      <FieldGroup>
        <Label hint={`${yearRange.min}~${yearRange.max}`}>생년월일</Label>
        <div className="grid grid-cols-[1.3fr_1fr_1fr] gap-2">
          <input
            className="field tnum px-3 py-3 text-center text-[16px]"
            inputMode="numeric"
            autoComplete="bday-year"
            placeholder="1990"
            aria-label="연"
            value={value.year}
            onChange={(e) => set('year', digits(e.target.value, 4))}
          />
          <input
            className="field tnum px-3 py-3 text-center text-[16px]"
            inputMode="numeric"
            placeholder="6"
            aria-label="월"
            value={value.month}
            onChange={(e) => set('month', digits(e.target.value, 2))}
          />
          <input
            className="field tnum px-3 py-3 text-center text-[16px]"
            inputMode="numeric"
            placeholder="15"
            aria-label="일"
            value={value.day}
            onChange={(e) => set('day', digits(e.target.value, 2))}
          />
        </div>
        <FieldError message={errors.year || errors.month || errors.day || errors.isLeapMonth} />
      </FieldGroup>
    </>
  );
}
