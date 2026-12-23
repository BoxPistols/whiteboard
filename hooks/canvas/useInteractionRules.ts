import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen } from '@/lib/canvas/events'
import { isReachable, pickObject } from '@/lib/canvas/hitTest'
import { setInteractionPolicy } from '@/lib/canvas/interaction'
import { internalsOf } from '@/lib/canvas/internals'
import { isActionCancelled } from '@/lib/canvas/pointerAction'
import { toScene } from '@/lib/canvas/viewport'
import { selectObjects } from '@/lib/editor/objectGraph'
import { pickMarqueeTargets } from '@/lib/frames/frameHitTest'
import { isInOpenGroup } from '@/lib/groups/groupEditing'
import type { Point2D } from '@/lib/geometry/linear'
import { getTextSession, isInsideTextSession } from '@/lib/text/inlineEditor'

// クリックや範囲選択で、どの要素を対象にするかの決まり
export const useInteractionRules = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const pick = (objects: fabric.Object[], pointer: Point2D): fabric.Object | undefined => {
      const point = toScene(canvas, pointer)
      const session = getTextSession(canvas)
      if (session && objects.includes(session.editor) && isInsideTextSession(session, point)) {
        return session.editor
      }
      const candidates = objects.filter((obj) => isReachable(canvas, obj))
      const selected = canvas.getActiveObjects().filter((obj) => candidates.includes(obj))
      return pickObject(canvas, candidates, point, selected)
    }
    // Shift を押しながら囲むと、いまの選択に足す。
    // 何もない場所を押した時点で選択は外れるため、その前に控えておく
    let kept: fabric.Object[] = []
    const refineMarquee = (objects: fabric.Object[]) => {
      const inScope = objects.filter((o) => isInOpenGroup(canvas, o))
      const picked = pickMarqueeTargets(canvas, inScope)
      if (kept.length === 0) return picked
      const all = new Set([...kept, ...picked])
      return [...canvas.getObjects()].reverse().filter((o) => all.has(o))
    }
    setInteractionPolicy(canvas, { pick, refineMarquee })
    const unlisten = listen(canvas, {
      'mouse:down:before': ({ e }) => {
        kept = (e as MouseEvent).shiftKey ? canvas.getActiveObjects() : []
      },
      // 少しも動かさずに離したときは、fabric が範囲選択をしない。
      // 揺れたときと同じように、押した所のフレームを選び、Shift を押していれば選んでいたものも残す
      'mouse:up': ({ isClick }) => {
        if (!isClick || !internalsOf(canvas)._groupSelector || isActionCancelled(canvas)) return
        const picked = refineMarquee(canvas.getObjects())
        if (picked.length > 0) selectObjects(canvas, picked)
      },
    })
    return () => {
      unlisten()
      setInteractionPolicy(canvas, null)
    }
  }, [canvas])
}
