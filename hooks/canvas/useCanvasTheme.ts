import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen } from '@/lib/canvas/events'
import { internalsOf } from '@/lib/canvas/internals'
import { getBoardColor } from '@/lib/editor/boardTone'
import { applyCurrentStyles } from '@/lib/slices/componentHelpers'
import { useCanvasStore } from '@/lib/store'

// 画面の明暗・背景色・デザイントークンの変更を、ボードの要素に反映する。
// 色の見え方だけを変えるため、取り消しの回数は増やさず、自動保存も動かさない
export const useCanvasTheme = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const { getState, subscribe } = useCanvasStore
    const applyStyles = () => {
      canvas.backgroundColor = getBoardColor(getState())
      applyCurrentStyles(getState, canvas)
      canvas.requestRenderAll()
    }
    applyStyles()

    // 文字を別の色の図形の上へ動かしたときなど、後ろにあるものが変わったら、色を決め直す。
    // まとめて出し入れしたときも1回で済むよう、次に描く直前まで待つ。引いている間は、離すまで変えない
    let isStale = false
    const markStale = () => {
      isStale = true
    }
    const settle = () => {
      if (!isStale || internalsOf(canvas)._currentTransform) return
      isStale = false
      getState().settleColors()
    }
    const unlisten = listen(canvas, {
      'object:modified': markStale,
      'object:added': markStale,
      'object:removed': markStale,
      'before:render': settle,
    })
    const unsubscribe = subscribe((state, previous) => {
      const isBoardChanged = getBoardColor(state) !== getBoardColor(previous)
      if (isBoardChanged || state.tokensData !== previous.tokensData) applyStyles()
      // 記録も合わせておかないと、次に何も変えずに書き終えたときなどに、色の違いが変更として残る
      if (isBoardChanged && state.history.length > 0) getState().amendHistory()
    })
    return () => {
      unlisten()
      unsubscribe()
    }
  }, [canvas])
}
