'use client'

import { useRef, useState, type ReactNode } from 'react'
import type { fabric } from 'fabric'
import { PopoverScope } from '@/components/ui/PopoverScope'
import { FLOATING_CLASS } from '@/components/ui/styles'
import { useIsWriting } from '@/hooks/canvas/useIsWriting'
import { useSelectionAnchor } from '@/hooks/canvas/useSelectionAnchor'
import { useElementWidth } from '@/hooks/useElementWidth'
import { useFloating } from '@/hooks/useFloating'
import { useHeldKey } from '@/hooks/useHeldKey'
import { getViewBounds, type AnchorRect } from '@/lib/dom/placement'
import { handleToolbarKeys } from '@/lib/dom/toolbarKeys'
import { EDITOR_LABELS } from '@/lib/editor/labels'
import { getClearArea, revealSelection } from '@/lib/editor/reveal'
import { SELECTION_BAR_ID } from '@/lib/editor/selectionBar'
import { toClientRect } from '@/lib/editor/selectionRect'
import { hasValue } from '@/lib/editor/selectionValues'
import type { SceneBox } from '@/lib/geometry/absolute'
import { useCanvasStore, type SelectionKind } from '@/lib/store'
import SelectionActions from './selection/SelectionActions'

const BAR_CLASS = `pointer-events-auto flex h-10 items-center gap-0.5 rounded-lg p-1 touch:h-[3.25rem] ${FLOATING_CLASS}`

// どちらのバーにも付ける。id は、キーでバーへ移るときの目印
const BAR_PROPS = {
  id: SELECTION_BAR_ID,
  role: 'toolbar',
  'aria-label': EDITOR_LABELS.selectionBar,
  onKeyDown: handleToolbarKeys,
}

const GAP = 12
// ボードの端との間
const MARGIN = 8
// フレームの上には見出しがある
const FRAME_GAP = 32
// 要素の下には回転のつまみがある
const BELOW_GAP = 44
// 左上のメニューと、下のツールバーには重ねない
const TOP_INSET = 48
const BOTTOM_INSET = 56

interface BarProps {
  // 選択中の要素が、画面のどこに見えているか
  getTarget: () => AnchorRect
  children: ReactNode
}

interface FloatingBarProps extends BarProps {
  canvas: fabric.Canvas
  kind: SelectionKind
  // Shift を押しながら選び足している間は、バーの下にある要素も押せるようにする
  isPassing: boolean
  // 中身が「完了」だけのとき。Esc の無い、指で操作する端末でだけ出す
  isTouchOnly?: boolean
}

// 要素のそばに浮かせるバー
function FloatingBar({
  canvas,
  getTarget,
  kind,
  isPassing,
  isTouchOnly,
  children,
}: FloatingBarProps) {
  const ref = useRef<HTMLDivElement>(null)
  const boardWidth = useElementWidth(canvas.getElement())
  const getBounds = (): AnchorRect => {
    const { left, right, top, bottom } = canvas.getElement().getBoundingClientRect()
    // 部品の編集中は、上に出ている帯の「完了」も隠さない
    const area = getClearArea(canvas)
    const limit = top + Math.max(TOP_INSET, area.top)
    const target = getTarget()
    // 上に入りきらないフレームでは、名前に重ねず、枠の中に出す
    const isTight = target.top - FRAME_GAP - (ref.current?.offsetHeight ?? 0) < limit + MARGIN
    return {
      left,
      right,
      top: kind === 'frame' && isTight ? Math.max(limit, target.top) : limit,
      // 下の道具が2段のときも、重ねない
      bottom: Math.min(bottom - BOTTOM_INSET, top + area.bottom),
    }
  }
  const isEditing = useCanvasStore((s) => !!s.componentEdit)
  const getClearBounds = (): AnchorRect => {
    const view = getViewBounds()
    const boardTop = canvas.getElement().getBoundingClientRect().top
    return { ...view, top: Math.max(view.top, boardTop + getClearArea(canvas).top) }
  }
  const style = useFloating(ref, getTarget, {
    side: 'top',
    align: 'center',
    gap: kind === 'frame' ? FRAME_GAP : GAP,
    flipGap: BELOW_GAP,
    getBounds,
  })

  return (
    <div
      ref={ref}
      {...BAR_PROPS}
      // ボードの幅に入りきらない分は、中で横に送る
      style={{ ...style, maxWidth: boardWidth - MARGIN * 2 }}
      className={`fixed z-20 w-max ${BAR_CLASS} ${isTouchOnly ? 'hidden touch:flex' : ''} ${
        isPassing ? '!pointer-events-none !opacity-30 [&_*]:!pointer-events-none' : ''
      }`}
    >
      {/* 部品の編集中は、上に出ている帯の「完了」を小窓で隠さない。
          描くたびに新しい値を渡し、バーが動いたら、開いている小窓も位置を合わせ直すようにする */}
      <PopoverScope.Provider
        value={{ getAvoid: getTarget, getBounds: isEditing ? getClearBounds : undefined }}
      >
        {children}
      </PopoverScope.Provider>
    </div>
  )
}

// 狭い画面で、ツールバーの上に固定するバー。
// 小窓がよけきれないことが多いため、ボードの方も動かす。下のツールバーには重ねない
function DockedBar({ getTarget, children }: BarProps) {
  const ref = useRef<HTMLDivElement>(null)
  const getBounds = (): AnchorRect => {
    const view = getViewBounds()
    return { ...view, bottom: ref.current?.getBoundingClientRect().bottom ?? view.bottom }
  }
  return (
    <div ref={ref} {...BAR_PROPS} className={`${BAR_CLASS} max-w-full`}>
      <PopoverScope.Provider value={{ getAvoid: getTarget, getBounds, reveal: revealSelection }}>
        {children}
      </PopoverScope.Provider>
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
  const isRenaming = useCanvasStore((s) => s.isRenamingFrame)
  const [box, setBox] = useState<SceneBox | null>(null)
  const isWriting = useIsWriting(canvas)
  // バーが出る前から押していることもあるため、出ていない間も見ておく
  const isShiftHeld = useHeldKey('Shift')
  useSelectionAnchor(canvas, setBox)
  if (!canvas || !box || !props?.kind) return null

  const getTarget = () => toClientRect(canvas, box)
  const actions = (
    <SelectionActions canvas={canvas} props={props} isWriting={isWriting} isDocked={!isFloating} />
  )
  if (isFloating && isRenaming) return null
  if (!isFloating) return <DockedBar getTarget={getTarget}>{actions}</DockedBar>
  return (
    <FloatingBar
      canvas={canvas}
      getTarget={getTarget}
      kind={props.kind}
      isPassing={isShiftHeld && !isWriting}
      isTouchOnly={isWriting && !hasValue(props, 'fontSize')}
    >
      {actions}
    </FloatingBar>
  )
}
