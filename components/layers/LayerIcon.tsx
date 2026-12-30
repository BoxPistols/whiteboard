import {
  ArrowIcon,
  CircleIcon,
  ComponentIcon,
  DiamondIcon,
  FolderIcon,
  FrameIcon,
  GroupIcon,
  ImageIcon,
  LineIcon,
  MosaicIcon,
  PencilIcon,
  RectangleIcon,
  StickyIcon,
  TextIcon,
  TriangleIcon,
} from '@/components/icons'
import type { LayerIconType } from '@/hooks/layers/useLayerIconTypes'

const ICONS = {
  RECTANGLE: RectangleIcon,
  ELLIPSE: CircleIcon,
  POLYGON: DiamondIcon,
  TRIANGLE: TriangleIcon,
  MOSAIC: MosaicIcon,
  LINE: LineIcon,
  ARROW: ArrowIcon,
  TEXT: TextIcon,
  STICKY: StickyIcon,
  VECTOR: PencilIcon,
  IMAGE: ImageIcon,
  GROUP: GroupIcon,
  FRAME: FolderIcon,
  SECTION: FrameIcon,
  INSTANCE: ComponentIcon,
} satisfies Record<LayerIconType, unknown>

interface LayerIconProps {
  type: LayerIconType
  className?: string
}

// 何のレイヤーかを表すアイコン。部品だけは、ボードの枠と同じ色で見分けられるようにする
export default function LayerIcon({ type, className = '' }: LayerIconProps) {
  const Icon = ICONS[type]
  return (
    <Icon
      size={16}
      className={`flex-shrink-0 ${type === 'INSTANCE' ? 'text-component' : 'text-sub'} ${className}`}
    />
  )
}
