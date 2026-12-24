import { useCallback, useEffect, useState } from 'react'
import type { fabric } from 'fabric'
import { FRAME_RENAME_EVENT, isScreenRender, listen } from '@/lib/canvas/events'
import { getTitleBox } from '@/lib/frames/frameTitle'
import type { SceneBox } from '@/lib/geometry/absolute'
import { useCanvasStore } from '@/lib/store'

interface RenamingFrame {
  frame: fabric.Object
  // 見出しの場所（キャンバスの左上から測った画面上の位置）
  box: SceneBox
}

const isSame = (a: SceneBox, b: SceneBox): boolean =>
  a.left === b.left && a.top === b.top && a.width === b.width

// 見出しをダブルクリックしたフレームと、その場所を返す。画面を動かしても、見出しに付いていく
export const useFrameRename = (canvas: fabric.Canvas | null) => {
  const [renaming, setRenaming] = useState<RenamingFrame | null>(null)
  const close = useCallback(() => setRenaming(null), [])
  const frame = renaming?.frame
  const isRenaming = !!renaming

  // 入力欄に、操作バーが重ならないようにする
  useEffect(() => {
    if (!isRenaming) return
    const { setIsRenamingFrame } = useCanvasStore.getState()
    setIsRenamingFrame(true)
    return () => setIsRenamingFrame(false)
  }, [isRenaming])

  useEffect(() => {
    if (!canvas) return
    return listen(canvas, {
      [FRAME_RENAME_EVENT]: ({ target }) => {
        const box = target && getTitleBox(canvas, target)
        if (target && box) setRenaming({ frame: target, box })
      },
    })
  }, [canvas])

  useEffect(() => {
    if (!canvas || !frame) return
    return listen(canvas, {
      'after:render': (event) => {
        if (!isScreenRender(canvas, event)) return
        const box = frame.canvas ? getTitleBox(canvas, frame) : null
        setRenaming((current) =>
          !box ? null : current && !isSame(current.box, box) ? { frame, box } : current
        )
      },
    })
  }, [canvas, frame])

  return { renaming, close }
}
