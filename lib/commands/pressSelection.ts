import type { fabric } from 'fabric'
import { isReachable } from '../canvas/hitTest'
import { selectObjects } from '../editor/objectGraph'
import { setSelectionOrder } from '../editor/selectionOrder'
import type { Command, CommandContext } from './commandTypes'

const isAvailable = (canvas: fabric.Canvas, obj: fabric.Object): boolean =>
  canvas.contains(obj) && !!obj.selectable && isReachable(canvas, obj)

// 長押しで触れる前に選んでいて、いまも選べるもの
const getKept = ({ canvas, press }: CommandContext): fabric.Object[] =>
  press?.selected.filter((obj) => isAvailable(canvas, obj)) ?? []

// 指では、キーを押しながら選べない。長押しのメニューから、触れる前の選択に足したり、外したりする
export const addToSelectionCommand: Command = {
  isEnabled: (context) => {
    const { canvas, press } = context
    const kept = getKept(context)
    return (
      !!press &&
      isAvailable(canvas, press.target) &&
      kept.length > 0 &&
      !kept.includes(press.target)
    )
  },
  run: (context) => {
    const { canvas, press } = context
    if (!press) return
    const kept = getKept(context)
    // 長押しした時点で、選択はいったん押したものだけになり、前に選んだ順が消えている
    setSelectionOrder(canvas, [...kept, press.target])
    selectObjects(canvas, [...kept, press.target])
  },
}

export const removeFromSelectionCommand: Command = {
  isEnabled: (context) => {
    const kept = getKept(context)
    return kept.length > 1 && kept.some((obj) => obj === context.press?.target)
  },
  run: (context) => {
    const { canvas, press } = context
    selectObjects(
      canvas,
      getKept(context).filter((obj) => obj !== press?.target)
    )
  },
}
