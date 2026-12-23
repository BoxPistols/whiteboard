'use client'

import { useRef, useState, type ReactNode } from 'react'
import type { fabric } from 'fabric'
import { FLOATING_CLASS } from '@/components/ui/styles'
import { useIsWriting } from '@/hooks/canvas/useIsWriting'
import { useSelectionAnchor } from '@/hooks/canvas/useSelectionAnchor'
import { useFloating } from '@/hooks/useFloating'
import type { AnchorRect } from '@/lib/dom/placement'
import { EDITOR_LABELS } from '@/lib/editor/labels'
import { getClearArea } from '@/lib/editor/reveal'
import { hasValue } from '@/lib/editor/selectionValues'
import type { SceneBox } from '@/lib/geometry/absolute'
import { useCanvasStore, type SelectionKind } from '@/lib/store'
import SelectionActions from './selection/SelectionActions'

const BAR_CLASS = `pointer-events-auto flex h-10 items-center gap-0.5 rounded-lg p-1 touch:h-[52px] ${FLOATING_CLASS}`

const GAP = 12
// フレームの上には見出しがある
const FRAME_GAP = 32
// 要素の下には回転のつまみがある
const BELOW_GAP = 44
// 左上のメニューと、下のツールバーには重ねない
const TOP_INSET = 48
const BOTTOM_INSET = 56

interface FloatingBarProps {
  canvas: fabric.Canvas
  // 選択中の要素の範囲（キャンバスの左上から測った画面上の位置）
  box: SceneBox
  kind: SelectionKind
  // 中身が「完了」だけのとき。Esc の無い、指で操作する端末でだけ出す
  isTouchOnly?: boolean
  children: ReactNode
}

function FloatingBar({ canvas, box, kind, isTouchOnly, children }: FloatingBarProps) {
  const ref = useRef<HTMLDivElement>(null)
  const getBounds = (): AnchorRect => {
    const { left, right, top, bottom } = canvas.getElement().getBoundingClientRect()
    // 部品の編集中は、上に出ている帯の「完了」も隠さない
    const inset = Math.max(TOP_INSET, getClearArea(canvas).top)
    return { left, right, top: top + inset, bottom: bottom - BOTTOM_INSET }
  }
  const getAnchor = (): AnchorRect => {
    const { left, top } = canvas.getElement().getBoundingClientRect()
    return {
      left: left + box.left,
      right: left + box.left + box.width,
      top: top + box.top,
      bottom: top + box.top + box.height,
    }
  }
  const placement = {
    side: 'top',
    align: 'center',
    gap: kind === 'frame' ? FRAME_GAP : GAP,
    flipGap: BELOW_GAP,
  } as const
  const style = useFloating(ref, getAnchor, placement, getBounds)

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label={EDITOR_LABELS.selectionBar}
      style={style}
      className={`fixed z-20 ${BAR_CLASS} ${isTouchOnly ? 'hidden touch:flex' : ''}`}
    >
      {children}
    </div>
  )
}

interface SelectionBarProps {
  // 選んだ要素のそばに浮かせる。狭い画面では、置かれた場所にそのまま出す
  isFloating?: boolean
}

// 選んだ要素に、よく使う操作を並べたバー
export default function SelectionBar({ isFloating }: SelectionBarProps) {
  const canvas = useCanvasStore((s) => s.fabricCanvas)
  const props = useCanvasStore((s) => s.selectedObjectProps)
  const [box, setBox] = useState<SceneBox | null>(null)
  const isWriting = useIsWriting(canvas)
  useSelectionAnchor(canvas, setBox)
  if (!canvas || !box || !props?.kind) return null

  const actions = <SelectionActions props={props} isWriting={isWriting} isDocked={!isFloating} />
  if (isFloating) {
    return (
      <FloatingBar
        canvas={canvas}
        box={box}
        kind={props.kind}
        isTouchOnly={isWriting && !hasValue(props, 'fontSize')}
      >
        {actions}
      </FloatingBar>
    )
  }
  return (
    <div
      role="toolbar"
      aria-label={EDITOR_LABELS.selectionBar}
      className={`${BAR_CLASS} max-w-full`}
    >
      {actions}
    </div>
  )
}
