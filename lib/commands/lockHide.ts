import type { Layer } from '@/types'
import { NOTICE_LABELS } from '../editor/labels'
import { selectLayers } from '../editor/layerSelection'
import { useCanvasStore, type CanvasStore } from '../store'
import type { Command } from './commandTypes'

interface Switch {
  isOn: (layer: Layer) => boolean
  set: (ids: string[], isOn: boolean) => void
  doneLabel: string
  revertLabel: string
}

// ロックと隠すを、同じ操作のくり返しで入れたり切ったりできるようにする
const createSwitch = ({ isOn, set, doneLabel, revertLabel }: Switch): Command => {
  // 入れるとボードでの選択が外れるため、もう一度押したときに戻せるよう、直前の対象を控えておく
  let lastIds: string[] = []

  const getTargets = ({ layers, selectedLayerIds }: CanvasStore): Layer[] =>
    selectedLayerIds.length > 0
      ? layers.filter((l) => selectedLayerIds.includes(l.id))
      : layers.filter((l) => lastIds.includes(l.id) && isOn(l))

  const turnOff = (ids: string[]): void => {
    lastIds = []
    set(ids, false)
    selectLayers(ids)
  }

  return {
    isEnabled: ({ state }) => getTargets(state).length > 0,
    run: ({ state }) => {
      const targets = getTargets(state)
      const ids = targets.map((l) => l.id)
      if (targets.every(isOn)) {
        turnOff(ids)
        return
      }
      set(ids, true)
      lastIds = ids
      state.showNotice(doneLabel, {
        label: revertLabel,
        run: () => {
          // 知らせが出ている間に、消したり別のページへ移ったりしていれば、何もしない
          const { layers } = useCanvasStore.getState()
          const rest = layers.filter((l) => ids.includes(l.id) && isOn(l)).map((l) => l.id)
          if (rest.length > 0) turnOff(rest)
        },
      })
    },
  }
}

export const lockCommand = createSwitch({
  isOn: (layer) => layer.locked,
  set: (ids, isOn) => useCanvasStore.getState().setLayersLocked(ids, isOn),
  doneLabel: NOTICE_LABELS.locked,
  revertLabel: NOTICE_LABELS.unlock,
})

export const hideCommand = createSwitch({
  isOn: (layer) => !layer.visible,
  set: (ids, isOn) => useCanvasStore.getState().setLayersVisible(ids, !isOn),
  doneLabel: NOTICE_LABELS.hidden,
  revertLabel: NOTICE_LABELS.show,
})
