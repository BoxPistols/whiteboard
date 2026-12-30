'use client'

import { useEffect, useRef, useState, type ComponentType, type MouseEvent } from 'react'
import { flushSync } from 'react-dom'
import {
  ArrowIcon,
  ChevronDownIcon,
  CircleIcon,
  DiamondIcon,
  EraserIcon,
  FrameIcon,
  HandIcon,
  LineIcon,
  LockIcon,
  MosaicIcon,
  PencilIcon,
  RectangleIcon,
  ScaleIcon,
  SelectIcon,
  StickyIcon,
  TextIcon,
  TriangleIcon,
  type IconProps,
} from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import Popover from '@/components/ui/Popover'
import { FLOATING_CLASS } from '@/components/ui/styles'
import { useShortcutText } from '@/hooks/useShortcutText'
import { runCommand } from '@/lib/commands/commands'
import { focusBoard } from '@/lib/dom/focus'
import { handleToolbarKeys } from '@/lib/dom/toolbarKeys'
import { EDITOR_LABELS } from '@/lib/editor/labels'
import { isStarterTool } from '@/lib/editor/starters'
import { TOOL_GROUPS, type ToolGroupId } from '@/lib/editor/toolGroups'
import { useCanvasStore } from '@/lib/store'
import type { Tool } from '@/types'

interface ToolItem {
  tool: Tool
  Icon: ComponentType<IconProps>
}

const GROUP_ICONS: Partial<Record<Tool, ComponentType<IconProps>>> = {
  rectangle: RectangleIcon,
  circle: CircleIcon,
  diamond: DiamondIcon,
  triangle: TriangleIcon,
  mosaic: MosaicIcon,
  arrow: ArrowIcon,
  line: LineIcon,
}

// 狭い画面でも1列に収まるよう、ボタンの幅は縮められるようにする
const TOOL_CLASS =
  'touch:!min-w-0 touch:w-11 touch:!flex-shrink [@media(pointer:fine)]:[@container_(max-width:22rem)]:w-10 [@container_(max-width:22rem)]:!min-w-0 [@container_(max-width:22rem)]:!flex-shrink'

// ツールを固定していることを示す印
const LockBadge = () => <LockIcon size={10} className="absolute right-1 top-1" />

// 拡大縮小の間は、選択ツールではなく「拡大縮小」を選んでいる見え方にする
const useSelectedTool = (): Tool | null =>
  useCanvasStore((s) => (s.scaleMode ? null : s.selectedTool))

function ToolButton({ tool, Icon }: ToolItem) {
  const isActive = useSelectedTool() === tool
  const isLocked = useCanvasStore((s) => s.isToolLocked)
  const setSelectedTool = useCanvasStore((s) => s.setSelectedTool)
  const { label, keys } = useShortcutText()(`setTool:${tool}`)
  // 1つ描くと選択に戻るツールは、もう一度押すと固定され、続けて使える
  const isSingleUse = isStarterTool(tool)

  const choose = () => {
    setSelectedTool(tool, { isLocked: isSingleUse && isActive && !isLocked })
    // キーで選んだときに、続けて Enter で置けるようにする
    if (isSingleUse) focusBoard()
  }

  return (
    <IconButton
      label={label}
      value={isSingleUse && isActive && isLocked ? EDITOR_LABELS.lockTool : undefined}
      shortcut={keys}
      size="lg"
      tone="solid"
      isActive={isActive}
      onClick={choose}
      className={TOOL_CLASS}
    >
      <Icon />
      {isSingleUse && isActive && isLocked && <LockBadge />}
    </IconButton>
  )
}

interface ToolGroupProps {
  group: ToolGroupId
}

// 似たツールをまとめたボタン。押すと前回使ったものを選び、ほかの候補を上に出す
function ToolGroup({ group }: ToolGroupProps) {
  const label = EDITOR_LABELS[group]
  const tools: readonly Tool[] = TOOL_GROUPS[group]
  const selectedTool = useSelectedTool()
  const isLocked = useCanvasStore((s) => s.isToolLocked)
  const setSelectedTool = useCanvasStore((s) => s.setSelectedTool)
  const textOf = useShortcutText()
  const last = useCanvasStore((s) => s.lastTools[group])
  const [opener, setOpener] = useState<HTMLElement | null>(null)
  const isActive = !!selectedTool && tools.includes(selectedTool)
  const Icon = GROUP_ICONS[last] ?? RectangleIcon
  const value = [
    textOf(`setTool:${last}`).label,
    ...(isActive && isLocked ? [EDITOR_LABELS.lockTool] : []),
  ].join(EDITOR_LABELS.separator)

  // 小窓を開いたまま、キーなどでほかのツールに変えたら閉じる
  const openedTool = useRef<Tool | null>(null)
  const isClosing = useRef(false)
  useEffect(() => {
    if (opener && openedTool.current !== selectedTool) {
      isClosing.current = true
      setOpener(null)
    } else if (!opener && isClosing.current) {
      isClosing.current = false
      // 閉じた小窓は、元のボタンへフォーカスを戻す。続けて Enter で置けるよう、ボードへ返す
      focusBoard()
    }
  }, [opener, selectedTool])

  const toggle = (e: MouseEvent<HTMLElement>) => {
    openedTool.current = last
    if (!isActive) setSelectedTool(last)
    setOpener(opener ? null : e.currentTarget)
  }
  const choose = (tool: Tool) => {
    setSelectedTool(tool, { isLocked })
    // 小窓が閉じると、フォーカスは元のボタンへ戻る。続けて Enter で置けるよう、その後でボードへ返す
    flushSync(() => setOpener(null))
    focusBoard()
  }

  return (
    <>
      <IconButton
        label={label}
        value={value}
        size="lg"
        tone="solid"
        isActive={isActive}
        aria-haspopup="dialog"
        aria-expanded={!!opener}
        hasTip={!opener}
        onClick={toggle}
        className={TOOL_CLASS}
      >
        <Icon />
        <ChevronDownIcon size={10} className="absolute bottom-0.5 right-0.5 rotate-180" />
        {isActive && isLocked && <LockBadge />}
      </IconButton>
      {opener && (
        <Popover
          label={label}
          anchor={opener}
          side="top"
          gap={12}
          onClose={() => setOpener(null)}
          className="flex items-center gap-0.5 !p-1"
        >
          {tools.map((tool) => {
            const ItemIcon = GROUP_ICONS[tool] ?? RectangleIcon
            return (
              <IconButton
                key={tool}
                label={textOf(`setTool:${tool}`).label}
                shortcut={textOf(`setTool:${tool}`).keys}
                size="lg"
                isActive={tool === selectedTool}
                onClick={() => choose(tool)}
              >
                <ItemIcon />
              </IconButton>
            )
          })}
          <span className="mx-0.5 h-6 w-px bg-line" />
          <IconButton
            label={EDITOR_LABELS.lockTool}
            size="lg"
            isActive={isLocked}
            onClick={() => setSelectedTool(last, { isLocked: !isLocked })}
          >
            <LockIcon size={18} />
          </IconButton>
        </Popover>
      )}
    </>
  )
}

function ScaleButton() {
  const isActive = useCanvasStore((s) => s.scaleMode)
  const { label, keys } = useShortcutText()('toggleScaleMode')
  return (
    <IconButton
      label={label}
      shortcut={keys}
      size="lg"
      tone="solid"
      isActive={isActive}
      onClick={() => runCommand('toggleScaleMode')}
    >
      <ScaleIcon />
    </IconButton>
  )
}

const Divider = () => (
  <span className="mx-0.5 h-6 w-px flex-shrink-0 bg-line touch:hidden [@container_(max-width:27rem)]:hidden" />
)

interface ToolbarProps {
  // 拡大縮小も出す。指の端末と狭い窓では省く
  isRoomy?: boolean
}

// 描く道具を選ぶバー（画面の下の中央）
export default function Toolbar({ isRoomy = true }: ToolbarProps) {
  return (
    <div
      role="toolbar"
      aria-label={EDITOR_LABELS.toolbar}
      onKeyDown={handleToolbarKeys}
      className={`pointer-events-auto flex max-w-full items-center gap-0.5 rounded-xl p-1 touch:gap-0 ${
        isRoomy
          ? 'flex-shrink-0 flex-wrap justify-center stacked:flex-shrink'
          : 'min-w-0 touch:[@container_(max-width:24rem)]:px-0'
      } ${FLOATING_CLASS}`}
    >
      <ToolButton tool="select" Icon={SelectIcon} />
      {/* 指では2本指でも画面を動かせるため、ほかのツールと1列に並ばない幅では省く */}
      <span className={isRoomy ? 'contents' : 'hidden [@container_(min-width:28rem)]:contents'}>
        <ToolButton tool="hand" Icon={HandIcon} />
      </span>
      {isRoomy && <ScaleButton />}
      <Divider />
      <ToolButton tool="sticky" Icon={StickyIcon} />
      <ToolGroup group="shapes" />
      <ToolGroup group="lines" />
      <ToolButton tool="text" Icon={TextIcon} />
      <ToolButton tool="pencil" Icon={PencilIcon} />
      <ToolButton tool="eraser" Icon={EraserIcon} />
      <ToolButton tool="frame" Icon={FrameIcon} />
    </div>
  )
}
