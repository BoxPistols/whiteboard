import { useId, type ReactNode } from 'react'

interface PanelSectionProps {
  title: string
  // 見出しの右端に置くボタン
  action?: ReactNode
  children: ReactNode
}

// パネルの1区画（見出しと中身）
export default function PanelSection({ title, action, children }: PanelSectionProps) {
  const titleId = useId()
  return (
    <section
      aria-labelledby={titleId}
      className="group/section space-y-2 border-b border-line px-3 py-3 last:border-b-0"
    >
      <div className="flex min-h-7 items-center justify-between gap-2">
        <h3 id={titleId} className="truncate text-xs font-semibold text-sub">
          {title}
        </h3>
        {action}
      </div>
      {children}
    </section>
  )
}
