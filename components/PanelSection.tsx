import type { ReactNode } from 'react'

interface PanelSectionProps {
  title: string
  action?: ReactNode
  children: ReactNode
}

// プロパティパネルの1区画（見出し＋中身）
export default function PanelSection({ title, action, children }: PanelSectionProps) {
  return (
    <section className="space-y-2 border-b border-gray-200 px-3 py-3 last:border-b-0 dark:border-gray-700">
      <div className="flex min-h-[22px] items-center justify-between gap-2">
        <h3 className="text-xs font-medium text-gray-700 dark:text-gray-300">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  )
}
