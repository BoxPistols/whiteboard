import type { fabric } from 'fabric'
import { usePointerTracking } from '../usePointerTracking'
import { useActionBoundary } from './useActionBoundary'
import { useAltDuplicate } from './useAltDuplicate'
import { useAutoLayerNames } from './useAutoLayerNames'
import { useCanvasTheme } from './useCanvasTheme'
import { useComponentEditScope } from './useComponentEditScope'
import { useClipboardEvents } from './useClipboardEvents'
import { useConnectors } from './useConnectors'
import { useEdgePan } from './useEdgePan'
import { useEraser } from './useEraser'
import { useFrames } from './useFrames'
import { useGrid } from './useGrid'
import { useGroupEditing } from './useGroupEditing'
import { useHoverOutline } from './useHoverOutline'
import { useInlineText } from './useInlineText'
import { useInteractionRules } from './useInteractionRules'
import { useLineTools } from './useLineTools'
import { useModifierKeys } from './useModifierKeys'
import { useMoveSnapping } from './useMoveSnapping'
import { usePageSync } from './usePageSync'
import { usePenTool } from './usePenTool'
import { usePointerCapture } from './usePointerCapture'
import { useRotationSnap } from './useRotationSnap'
import { useSelectionGestures } from './useSelectionGestures'
import { useSelectionOrder } from './useSelectionOrder'
import { useSelectionSync } from './useSelectionSync'
import { useShapeTools } from './useShapeTools'
import { useSmartResize } from './useSmartResize'
import { useSnapGuides } from './useSnapGuides'
import { useStrayPress } from './useStrayPress'
import { useTextTool } from './useTextTool'
import { useToolMode } from './useToolMode'
import { useTouchGestures } from './useTouchGestures'
import { useTransformCancel } from './useTransformCancel'
import { useViewportControls } from './useViewportControls'
import { useWritingFocus } from './useWritingFocus'
import { useWritingHover } from './useWritingHover'
import { useWritingView } from './useWritingView'

// ボードの操作をまとめて有効にする。
// 同じイベントを複数のフックが受け取るため、上から順に実行されることを前提にしている:
// 押したとき  : 中止の印を消す → 書きかけの文字を確定 → 開いているグループを閉じる → 選び方を決める → 文字の編集
// 動かしたとき: 吸着 → フレームの中身 → 元の場所に残す複製 → つながった線 → パネルの表示
// 終えたとき  : 大きさを確定 → 所属と自動配置 → 線のつながり → パネルの表示 → 保存と履歴
export const useBoard = (canvas: fabric.Canvas | null) => {
  useStrayPress(canvas)
  usePointerTracking()
  usePointerCapture(canvas)
  useTransformCancel(canvas)
  useActionBoundary(canvas)
  useToolMode(canvas)
  useInteractionRules(canvas)
  useViewportControls(canvas)
  useTouchGestures(canvas)

  useGroupEditing(canvas)
  useComponentEditScope(canvas)
  useSelectionGestures(canvas)
  useHoverOutline(canvas)
  useInlineText(canvas)
  useWritingFocus(canvas)
  useWritingHover(canvas)
  useWritingView(canvas)

  useShapeTools(canvas)
  useLineTools(canvas)
  useTextTool(canvas)
  usePenTool(canvas)
  useEraser(canvas)

  useSmartResize(canvas)
  useRotationSnap(canvas)
  useMoveSnapping(canvas)
  useSnapGuides(canvas)
  useFrames(canvas)
  useAltDuplicate(canvas)
  useModifierKeys(canvas)
  useEdgePan(canvas)
  useConnectors(canvas)
  useAutoLayerNames(canvas)
  useSelectionSync(canvas)
  useSelectionOrder(canvas)

  useClipboardEvents(canvas)
  useCanvasTheme(canvas)
  useGrid(canvas)
  usePageSync(canvas)
}
