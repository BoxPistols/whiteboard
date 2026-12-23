'use client'

import type { ComponentType } from 'react'
import type { IconProps } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import type { TipAlign } from '@/components/ui/tip'
import { useShortcutText } from '@/hooks/useShortcutText'
import { runCommand } from '@/lib/commands/commands'

interface CommandButtonProps {
  // lib/commands の操作の名前
  id: string
  Icon: ComponentType<IconProps>
  // 指定が無ければ、キー操作の一覧にある名前を使う
  label?: string
  // いまは押しても何も起きない
  isUnavailable?: boolean
  // 指の端末では、絵の横に名前も見せる（マウスを重ねて名前を確かめられないため）
  isNamedOnTouch?: boolean
  tipAlign?: TipAlign
}

// 押すと操作を1つ実行するボタン。名前とキーは、キー操作の一覧に合わせる
export default function CommandButton({
  id,
  Icon,
  label,
  isUnavailable,
  isNamedOnTouch,
  tipAlign,
}: CommandButtonProps) {
  const text = useShortcutText()(id)
  const name = label ?? text.label
  return (
    <IconButton
      label={name}
      shortcut={text.keys}
      isUnavailable={isUnavailable}
      tipAlign={tipAlign}
      className={isNamedOnTouch ? 'touch:px-2.5' : undefined}
      onClick={() => runCommand(id)}
    >
      <Icon size={18} />
      {isNamedOnTouch && (
        <span className="hidden whitespace-nowrap pl-1.5 text-sm touch:inline">{name}</span>
      )}
    </IconButton>
  )
}
