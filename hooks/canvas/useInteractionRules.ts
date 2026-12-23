import { useEffect } from 'react'
import type { fabric } from 'fabric'
import { listen } from '@/lib/canvas/events'
import { isLineHit } from '@/lib/canvas/hitTest'
import { setInteractionPolicy } from '@/lib/canvas/interaction'
import { toScene } from '@/lib/canvas/viewport'
import { isFrameHit, pickMarqueeTargets } from '@/lib/frames/frameHitTest'
import { isFrame } from '@/lib/frames/frames'
import { isInOpenGroup } from '@/lib/groups/groupEditing'
import type { Point2D } from '@/lib/geometry/linear'
import { getTextSession, isInsideTextSession } from '@/lib/text/inlineEditor'

// クリックや範囲選択で、どの要素を対象にするかの決まり
export const useInteractionRules = (canvas: fabric.Canvas | null) => {
  useEffect(() => {
    if (!canvas) return
    const hitTest = (obj: fabric.Object, pointer: Point2D): boolean | undefined => {
      if (!obj.visible || !obj.evented) return undefined
      if (!isInOpenGroup(canvas, obj)) return false
      const session = getTextSession(canvas)
      if (session?.editor === obj) {
        return isInsideTextSession(session, toScene(canvas, pointer)) || undefined
      }
      return isFrame(obj) ? isFrameHit(canvas, obj, pointer) : isLineHit(canvas, obj, pointer)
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
    setInteractionPolicy(canvas, { hitTest, refineMarquee })
    const unlisten = listen(canvas, {
      'mouse:down:before': ({ e }) => {
        kept = (e as MouseEvent).shiftKey ? canvas.getActiveObjects() : []
      },
    })
    return () => {
      unlisten()
      setInteractionPolicy(canvas, null)
    }
  }, [canvas])
}
