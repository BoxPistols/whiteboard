import DragGhost from '@/components/ui/DragGhost'
import type { PointerDrag } from '@/hooks/usePointerDrag'
import type { ComponentDefinition } from '@/lib/components/componentTypes'
import { useCanvasStore } from '@/lib/store'
import { useThumbnail } from './useThumbnail'

interface ComponentDragGhostProps {
  drag: PointerDrag<string>
  component: ComponentDefinition
}

// つかんでいる部品の写し。離したときに置かれる大きさと位置で見せる
export default function ComponentDragGhost({ drag, component }: ComponentDragGhostProps) {
  const picture = useThumbnail(component)
  const zoom = useCanvasStore((s) => s.fabricCanvas?.getZoom() ?? 1)
  return (
    <DragGhost drag={drag} isCentered>
      {/* 手元で作る小さな data URL のため、next/image の最適化は要らない */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={picture}
        alt=""
        width={component.width * zoom}
        height={component.height * zoom}
        className="max-w-none opacity-80"
      />
    </DragGhost>
  )
}
