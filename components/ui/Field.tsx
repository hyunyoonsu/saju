/**
 * 폼 공통 조각 — 라벨·도움말·오류 표시를 한 곳에서 관리한다.
 * 각 입력 컴포넌트가 저마다 라벨 마크업을 들고 있으면 간격이 조금씩 어긋난다.
 */

export function Label({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <div className="mb-2 flex items-baseline justify-between">
      <span className="text-[15px] font-semibold text-[--color-ink-900]">{children}</span>
      {hint ? <span className="text-[13px] text-[--color-ink-500]">{hint}</span> : null}
    </div>
  );
}

export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="mt-1.5 text-[13px] font-medium text-[--color-fire]">{message}</p>;
}

export function FieldGroup({ children }: { children: React.ReactNode }) {
  return <div className="mb-6">{children}</div>;
}

/** 두 개 이상 고르는 토글 묶음 (양력/음력, 성별) */
export function ChipGroup<T extends string>({
  value, options, onChange, ariaLabel
}: {
  value: T | null;
  options: { value: T; label: string; sub?: string }[];
  onChange: (v: T) => void;
  ariaLabel: string;
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="grid grid-cols-2 gap-2">
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`chip px-4 py-3 text-[15px] ${on ? 'chip-on' : ''}`}
          >
            {o.label}
            {o.sub ? <span className="ml-1 text-[13px] font-normal opacity-70">{o.sub}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

/** 체크박스 — 네이티브 체크박스는 색/크기 제어가 번거로워 직접 그린다(선 없이 채움으로만) */
export function Check({
  checked, onChange, label, description
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  description?: string;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center gap-3 rounded-xl px-1 py-2 text-left transition-colors hover:bg-[--color-ink-100]"
    >
      <span
        className={`flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[7px] transition-colors ${
          checked ? 'bg-[--color-brand]' : 'bg-[--color-ink-100]'
        }`}
      >
        {checked ? (
          <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden>
            <path d="M2.5 7.5L5.5 10.5L11.5 4" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : null}
      </span>
      <span>
        <span className="block text-[15px] font-medium text-[--color-ink-900]">{label}</span>
        {description ? (
          <span className="block text-[13px] text-[--color-ink-500]">{description}</span>
        ) : null}
      </span>
    </button>
  );
}
