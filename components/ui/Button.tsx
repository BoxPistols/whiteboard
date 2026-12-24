import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { keepBoardFocus } from '@/lib/dom/focus'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  // primary は、その場面でいちばん使ってほしい操作の1つだけに使う
  variant?: 'primary' | 'outline' | 'ghost' | 'link' | 'danger'
  children: ReactNode
}

const VARIANT_CLASS = {
  primary: 'bg-accent font-medium text-white enabled:hover:bg-accent-hover',
  outline: 'border border-line text-ink enabled:hover:bg-hover',
  ghost: 'text-ink enabled:hover:bg-hover',
  link: 'font-medium text-accent-ink enabled:hover:bg-hover',
  danger: 'text-danger enabled:hover:bg-hover',
}

// 文字のボタン
export default function Button({
  variant = 'outline',
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      onMouseDown={keepBoardFocus}
      className={`inline-flex h-8 flex-shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3 text-sm disabled:cursor-default disabled:opacity-45 touch:h-11 ${VARIANT_CLASS[variant]} ${className}`}
      {...rest}
    >
      {children}
    </button>
  )
}
