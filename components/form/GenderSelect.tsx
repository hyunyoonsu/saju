'use client';

import { Label, FieldError, FieldGroup, ChipGroup } from '@/components/ui/Field';

/**
 * 성별 — 대운(10년 단위 운의 흐름)의 진행 방향을 정한다.
 * 기본값을 미리 골라 두지 않는다. 조용히 반대 방향 대운이 나오면
 * 결과 전체가 어긋나는데 사용자는 알아챌 수 없다.
 */

export function GenderSelect({
  value, onChange, errors
}: {
  value: 'M' | 'F' | null;
  onChange: (v: 'M' | 'F') => void;
  errors: Record<string, string>;
}) {
  return (
    <FieldGroup>
      <Label hint="대운 방향을 정합니다">성별</Label>
      <ChipGroup
        ariaLabel="성별"
        value={value}
        options={[
          { value: 'M', label: '남성' },
          { value: 'F', label: '여성' }
        ]}
        onChange={onChange}
      />
      <FieldError message={errors.gender} />
    </FieldGroup>
  );
}
