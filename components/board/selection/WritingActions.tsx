'use client'

import type { fabric } from 'fabric'
import { CheckIcon, CopyIcon, PasteIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import ScrollRow from '@/components/ui/ScrollRow'
import { useHasTextRange } from '@/hooks/canvas/useHasTextRange'
import { useShortcutText } from '@/hooks/useShortcutText'
import { PANEL_LABELS } from '@/lib/editor/labels'
import type { ObjectProperties } from '@/lib/store'
import { canUseClipboard, copyWriting, pasteIntoWriting } from '@/lib/text/textClipboard'
import { stopTextEditing } from '@/lib/text/writing'
import StyleActions from './StyleActions'

const TOUCH_ONLY_CLASS = 'hidden touch:inline-flex'

interface WritingActionsProps {
  canvas: fabric.Canvas
  props: ObjectProperties
  // 狭い画面の下に固定するバー
  isDocked: boolean
}

// 文字を書いている間の操作。
// 指で操作する端末には ⌘C・⌘V・Esc が無いため、同じことをするボタンを添える
export default function WritingActions({ canvas, props, isDocked }: WritingActionsProps) {
  const textOf = useShortcutText()
  const hasRange = useHasTextRange(canvas)
  const actions = (
    <>
      <StyleActions props={props} isWriting />
      {canUseClipboard() && (
        <>
          {hasRange && (
            <IconButton
              label={textOf('copy').label}
              onClick={() => void copyWriting(canvas)}
              className={TOUCH_ONLY_CLASS}
            >
              <CopyIcon />
            </IconButton>
          )}
          <IconButton
            label={textOf('paste').label}
            onClick={() => void pasteIntoWriting(canvas)}
            className={TOUCH_ONLY_CLASS}
          >
            <PasteIcon />
          </IconButton>
        </>
      )}
    </>
  )
  return (
    <>
      {isDocked ? <ScrollRow>{actions}</ScrollRow> : actions}
      <IconButton
        label={PANEL_LABELS.done}
        onClick={() => stopTextEditing(canvas)}
        color="accent"
        className={TOUCH_ONLY_CLASS}
      >
        <CheckIcon />
      </IconButton>
    </>
  )
}
