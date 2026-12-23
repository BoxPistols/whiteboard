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
  tipAlign?: TipAlign
}

// 押すと操作を1つ実行するボタン。名前とキーは、キー操作の一覧に合わせる
export default function CommandButton({
  id,
  Icon,
  label,
  isUnavailable,
  tipAlign,
}: CommandButtonProps) {
  const text = useShortcutText()(id)
  return (
    <IconButton
      label={label ?? text.label}
      shortcut={text.keys}
      isUnavailable={isUnavailable}
      tipAlign={tipAlign}
      onClick={() => runCommand(id)}
    >
      <Icon size={18} />
    </IconButton>
  )
}
