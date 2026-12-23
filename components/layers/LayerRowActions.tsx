import { EyeIcon, EyeOffIcon, LockIcon, MoreIcon, UnlockIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import type { MenuItem } from '@/components/ui/Menu'
import MenuButton from '@/components/ui/MenuButton'
import { LAYER_LABELS } from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'
import type { Layer } from '@/types'

// ふだんは隠し、行に乗ったときと、キーで行に入ったときに出す
const ON_DEMAND = 'hidden group-focus-within/row:inline-flex group-hover/row:inline-flex'
// 左にあるロックのアイコンが、行に乗っても動かないよう、隠している間も場所を空けておく
const ON_DEMAND_IN_PLACE = 'invisible group-focus-within/row:visible group-hover/row:visible'
// 指の端末では、選んでいる行に出す。名前を読む場所が残らない幅のときは「…」のメニューにまかせる
const ON_TOUCH = 'touch:!visible touch:!inline-flex [@container_(max-width:220px)]:touch:!hidden'
const BUTTON_CLASS = 'hover:!bg-transparent hover:text-ink'

interface LayerRowActionsProps {
  layer: Layer
  isSelected: boolean
  tabIndex: number
  getMenu: () => MenuItem[][]
  onMenuSelect: (id: string) => void
}

// 行の右端に出すボタン。ロック中・非表示のときは、その状態が分かるよういつも出す
export default function LayerRowActions({
  layer,
  isSelected,
  tabIndex,
  getMenu,
  onMenuSelect,
}: LayerRowActionsProps) {
  const { toggleLayerLock, toggleLayerVisibility } = useCanvasStore.getState()
  const touchClass = isSelected ? ON_TOUCH : 'touch:!hidden'
  const eyeClass = layer.locked ? ON_DEMAND_IN_PLACE : ON_DEMAND
  return (
    <span className="flex flex-shrink-0">
      <IconButton
        label={layer.locked ? LAYER_LABELS.unlock : LAYER_LABELS.lock}
        value={layer.name}
        size="sm"
        tabIndex={tabIndex}
        onClick={() => toggleLayerLock(layer.id)}
        color="sub"
        className={`${BUTTON_CLASS} ${layer.locked ? '' : `${ON_DEMAND} ${touchClass}`}`}
      >
        {layer.locked ? <LockIcon size={16} /> : <UnlockIcon size={16} />}
      </IconButton>
      <IconButton
        label={layer.visible ? LAYER_LABELS.hide : LAYER_LABELS.show}
        value={layer.name}
        size="sm"
        tabIndex={tabIndex}
        onClick={() => toggleLayerVisibility(layer.id)}
        color="sub"
        className={`${BUTTON_CLASS} ${layer.visible ? `${eyeClass} ${touchClass}` : ''}`}
      >
        {layer.visible ? <EyeIcon size={16} /> : <EyeOffIcon size={16} />}
      </IconButton>
      {isSelected && (
        <span className="hidden touch:contents">
          <MenuButton
            label={LAYER_LABELS.menu}
            value={layer.name}
            getGroups={getMenu}
            onSelect={onMenuSelect}
            align="end"
            size="sm"
          >
            <MoreIcon size={16} />
          </MenuButton>
        </span>
      )}
    </span>
  )
}
