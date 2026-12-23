import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { keepBoardFocus } from '@/lib/dom/focus'
import { tipProps, type TipAlign, type TipSide } from './tip'

type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'title' | 'aria-label'> & {
  label: string
  // 説明に添えるキー（例: ⌘Z）
  shortcut?: string
  // オン・オフのあるボタンの状態。無いボタンでは指定しない
  isActive?: boolean
  size?: 'sm' | 'md' | 'lg'
  // オンのときの見え方。solid はツールのように1つだけ選ぶもの、soft は設定の切り替え
  tone?: 'solid' | 'soft'
  // オンでないときの色。className に色を渡すと、ここで付ける色と打ち消し合うため、必ずこれで選ぶ
  color?: keyof typeof COLOR_CLASS
  tipSide?: TipSide
  tipAlign?: TipAlign
  // 説明を出さない（ボタンの中に文字があり、名前が見えているとき）
  hasTip?: boolean
  children: ReactNode
}

const SIZE_CLASS = {
  sm: 'h-7 min-w-7 rounded',
  md: 'h-8 min-w-8 rounded-md',
  lg: 'h-10 min-w-10 rounded-lg',
}
const COLOR_CLASS = {
  ink: 'text-ink',
  sub: 'text-sub',
  accent: 'text-accent-ink',
  danger: 'text-danger',
}
const ACTIVE_CLASS = {
  solid: 'bg-accent text-white',
  soft: 'bg-accent/15 text-accent-ink',
}

// アイコンのボタン。マウスを重ねると、名前とキーを出す。
// 押してもフォーカスを奪わないため、文字を書いている途中でも使える
const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {
    label,
    shortcut,
    isActive,
    size = 'md',
    tone = 'soft',
    color = 'ink',
    tipSide,
    tipAlign,
    hasTip = true,
    className = '',
    children,
    ...rest
  },
  ref
) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      aria-pressed={isActive}
      onMouseDown={keepBoardFocus}
      {...(hasTip && tipProps({ label, shortcut, side: tipSide, align: tipAlign }))}
      className={`relative inline-flex flex-shrink-0 touch-manipulation select-none items-center justify-center disabled:cursor-default disabled:opacity-40 touch:h-11 touch:min-w-11 ${SIZE_CLASS[size]} ${
        isActive ? ACTIVE_CLASS[tone] : `${COLOR_CLASS[color]} enabled:hover:bg-hover`
      } ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
})

export default IconButton
