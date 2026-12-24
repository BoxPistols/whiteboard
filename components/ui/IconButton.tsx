import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { keepBoardFocus } from '@/lib/dom/focus'
import { PANEL_LABELS } from '@/lib/editor/labels'
import { tipProps, type TipAlign, type TipSide } from './tip'

type IconButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'title' | 'aria-label' | 'value'
> & {
  label: string
  // 読み上げの名前にだけ添える、いまの値や、どの行のものか（「文字の大きさ: 16」）
  value?: string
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
  // 押せない見た目にする。disabled と違い、キーで押した結果こうなっても、フォーカスがここに残る
  isUnavailable?: boolean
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

const nameWithValue = (label: string, value?: string): string =>
  value ? `${label}: ${value}` : label

// アイコンのボタン。マウスを重ねると、名前とキーを出す。
// 押してもフォーカスを奪わないため、文字を書いている途中でも使える
const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {
    label,
    value,
    shortcut,
    isActive,
    size = 'md',
    tone = 'soft',
    color = 'ink',
    tipSide,
    tipAlign,
    isUnavailable,
    hasTip = true,
    className = '',
    onClick,
    children,
    ...rest
  },
  ref
) {
  const name = nameWithValue(label, value)
  // 値がそろっていないことは「–」だけでは伝わらないため、説明にも書く
  const tip = value === PANEL_LABELS.mixed ? name : label
  return (
    <button
      ref={ref}
      type="button"
      aria-label={name}
      aria-pressed={isActive}
      aria-disabled={isUnavailable || undefined}
      onMouseDown={keepBoardFocus}
      {...(hasTip && tipProps({ label: tip, shortcut, side: tipSide, align: tipAlign }))}
      className={`relative inline-flex flex-shrink-0 touch-manipulation select-none items-center justify-center disabled:cursor-default disabled:opacity-40 touch:h-11 touch:min-w-11 ${SIZE_CLASS[size]} ${
        isUnavailable
          ? `cursor-default opacity-40 ${COLOR_CLASS[color]}`
          : isActive
            ? ACTIVE_CLASS[tone]
            : `${COLOR_CLASS[color]} enabled:hover:bg-hover`
      } ${className}`}
      {...rest}
      onClick={isUnavailable ? undefined : onClick}
    >
      {children}
    </button>
  )
})

export default IconButton
