'use client'

import type { ComponentType } from 'react'
import type { IconProps } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import type { TipAlign } from '@/components/ui/Tooltip'
import { useShortcutText } from '@/hooks/useShortcutText'
import { runCommand } from '@/lib/commands/commands'

interface CommandButtonProps {
  // lib/commands の操作の名前
  id: string
  Icon: ComponentType<IconProps>
  // 指定が無ければ、キー操作の一覧にある名前を使う
  label?: string
  isDisabled?: boolean
  tipAlign?: TipAlign
}

// 押すと操作を1つ実行するボタン。名前とキーは、キー操作の一覧に合わせる
export default function CommandButton({
  id,
  Icon,
  label,
  isDisabled,
  tipAlign,
}: CommandButtonProps) {
  const text = useShortcutText()(id)
  return (
    <IconButton
      label={label ?? text.label}
      shortcut={text.keys}
      disabled={isDisabled}
      tipAlign={tipAlign}
      onClick={() => runCommand(id)}
    >
      <Icon size={18} />
    </IconButton>
  )
}
