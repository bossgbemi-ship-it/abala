import type { ReactNode } from 'react';

interface Props { title: string; open?: boolean; onToggle?: (open: boolean) => void; children: ReactNode }

export function Disclosure({ title, open, onToggle, children }: Props) {
  return (
    <details
      className="group border-2 border-ink bg-white"
      open={open}
      onToggle={(e) => onToggle?.(e.currentTarget.open)}
    >
      <summary className="flex min-h-[3rem] cursor-pointer items-center justify-between gap-4 px-4 font-bold">
        {title}
        <svg viewBox="0 0 20 20" className="h-5 w-5 flex-none transition-transform duration-150 group-open:rotate-45" aria-hidden="true" stroke="currentColor" strokeWidth="3">
          <path d="M10 3v14M3 10h14" />
        </svg>
      </summary>
      <div className="space-y-4 border-t-2 border-ink p-4">{children}</div>
    </details>
  );
}
