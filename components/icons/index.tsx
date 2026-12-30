import type { ReactNode } from 'react'

export interface IconProps {
  className?: string
  size?: number
}

// 24×24 のます目に、太さ2の線で描くアイコンを作る。
// 名前はボタンの側に付けるため、読み上げからは外す
const createIcon = (displayName: string, content: ReactNode) => {
  const Icon = ({ className, size = 20 }: IconProps) => (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {content}
    </svg>
  )
  Icon.displayName = displayName
  return Icon
}

// 線だけのアイコン
const createPath = (displayName: string, d: string) => createIcon(displayName, <path d={d} />)

// 整列のアイコンに使う、塗りつぶした長方形 [x, y, 幅, 高さ]
const createBars = (displayName: string, line: string, bars: number[][]) =>
  createIcon(
    displayName,
    <>
      {line && <path d={line} />}
      {bars.map(([x, y, width, height]) => (
        <rect
          key={`${x},${y}`}
          x={x}
          y={y}
          width={width}
          height={height}
          rx="1"
          fill="currentColor"
          stroke="none"
        />
      ))}
    </>
  )

// --- ツール ---

export const SelectIcon = createPath('SelectIcon', 'M3 3l7.07 16.97 2.51-7.39 7.39-2.51L3 3z')
export const HandIcon = createPath(
  'HandIcon',
  'M8 13V6.5a1.5 1.5 0 0 1 3 0V11V4.5a1.5 1.5 0 0 1 3 0V11V6a1.5 1.5 0 0 1 3 0v6V9.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.6a6 6 0 0 1-4.7-2.3L4.4 15a1.6 1.6 0 0 1 2.4-2.1L8 14'
)
export const StickyIcon = createPath(
  'StickyIcon',
  'M15.5 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V8.5L15.5 3zM15 3v6h6'
)
export const RectangleIcon = createIcon(
  'RectangleIcon',
  <rect x="3" y="4.5" width="18" height="15" rx="2" />
)
export const CircleIcon = createIcon('CircleIcon', <circle cx="12" cy="12" r="9" />)
export const DiamondIcon = createPath('DiamondIcon', 'M12 3l9 9-9 9-9-9z')
export const TriangleIcon = createPath('TriangleIcon', 'M12 4l9 16H3z')
// 市松に塗ったます目。数で、モザイクの粗さを表す
const createChecker = (displayName: string, count: number) => {
  const size = 18 / count
  const cells = Array.from({ length: count * count }, (_, i) => [i % count, Math.floor(i / count)])
  return createIcon(
    displayName,
    cells
      .filter(([x, y]) => (x + y) % 2 === 0)
      .map(([x, y]) => (
        <rect
          key={`${x},${y}`}
          x={3 + x * size}
          y={3 + y * size}
          width={size}
          height={size}
          fill="currentColor"
          stroke="none"
        />
      ))
  )
}
export const MosaicFineIcon = createChecker('MosaicFineIcon', 6)
export const MosaicIcon = createChecker('MosaicIcon', 4)
export const MosaicCoarseIcon = createChecker('MosaicCoarseIcon', 2)
export const LineIcon = createPath('LineIcon', 'M5 19L19 5')
export const ArrowIcon = createPath('ArrowIcon', 'M5 19L19 5M9 5h10v10')
export const TextIcon = createPath('TextIcon', 'M5 7V4h14v3M9 20h6M12 4v16')
export const PencilIcon = createPath(
  'PencilIcon',
  'M13 21h8M15.4 4.6a2.1 2.1 0 0 1 3 0l1 1a2.1 2.1 0 0 1 0 3L8.5 19.5 3.5 20.5l1-5zM13 7l4 4'
)
export const EraserIcon = createPath(
  'EraserIcon',
  'M9 20l-4.6-4.6a2 2 0 0 1 0-2.8l8.2-8.2a2 2 0 0 1 2.8 0l4.2 4.2a2 2 0 0 1 0 2.8L11 20M8 8.9l7 7M9 20h11'
)
export const FrameIcon = createPath('FrameIcon', 'M7 3v18M17 3v18M3 7h18M3 17h18')
export const ImageIcon = createPath(
  'ImageIcon',
  'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM3 17l5-5 4 4 3-3 6 6M15.5 8.5h.01'
)
export const ScaleIcon = createPath('ScaleIcon', 'M4 14v6h6M20 10V4h-6M4 20L20 4')

// --- ボードでの操作 ---

export const ZoomIcon = createIcon(
  'ZoomIcon',
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-4-4M11 8v6M8 11h6" />
  </>
)
export const MarqueeIcon = createIcon(
  'MarqueeIcon',
  <>
    <rect x="3" y="3" width="14" height="14" rx="1" strokeDasharray="2.5 3.5" />
    <path d="M12 12l9 3.5-4 1.5-1.5 4z" />
  </>
)
export const SelectAddIcon = createPath('SelectAddIcon', 'M3 3h11v11H3zM18 14v8M14 18h8')
export const MenuCardIcon = createPath(
  'MenuCardIcon',
  'M6 3h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 8h8M8 12h8M8 16h8'
)
export const SnapOffIcon = createPath(
  'SnapOffIcon',
  'M7.5 4H9v2M9 11.5v.5a3 3 0 0 0 3.3 3M5 8v4a7 7 0 0 0 10 6.3M15 12V4h4v8a7 7 0 0 1-.7 3M15 8h4M3 3l18 18'
)

// --- 要素の種類 ---

export const ComponentIcon = createPath(
  'ComponentIcon',
  'M12 2l3.5 3.5L12 9 8.5 5.5zM12 15l3.5 3.5L12 22l-3.5-3.5zM5.5 8.5L9 12l-3.5 3.5L2 12zM18.5 8.5L22 12l-3.5 3.5L15 12z'
)
export const GroupIcon = createPath(
  'GroupIcon',
  'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 9h6v6H9z'
)
export const UngroupIcon = createPath('UngroupIcon', 'M4 4h9v9H4zM17 11h3v9h-9v-3')
export const FolderIcon = createPath(
  'FolderIcon',
  'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z'
)
export const FolderPlusIcon = createPath(
  'FolderPlusIcon',
  'M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2zM12 11v6M9 14h6'
)
export const TokenIcon = createPath(
  'TokenIcon',
  'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2 0-1.5-1-1.5-1-2.5 0-1 .8-1.5 2-1.5h2a4 4 0 0 0 4-4c0-4.5-4-8-9-8zM7.5 11h.01M10 7.5h.01M14.5 7.5h.01'
)

// --- 操作 ---

export const UndoIcon = createPath('UndoIcon', 'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11')
export const RedoIcon = createPath('RedoIcon', 'M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13')
export const ResetIcon = createPath(
  'ResetIcon',
  'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5'
)
export const MenuIcon = createPath('MenuIcon', 'M4 6h16M4 12h16M4 18h16')
export const GripIcon = createPath(
  'GripIcon',
  'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01'
)
export const MoreIcon = createIcon(
  'MoreIcon',
  <g fill="currentColor" stroke="none">
    <circle cx="5" cy="12" r="1.75" />
    <circle cx="12" cy="12" r="1.75" />
    <circle cx="19" cy="12" r="1.75" />
  </g>
)
export const PlusIcon = createPath('PlusIcon', 'M12 5v14M5 12h14')
export const MinusIcon = createPath('MinusIcon', 'M5 12h14')
export const XIcon = createPath('XIcon', 'M18 6L6 18M6 6l12 12')
export const CheckIcon = createPath('CheckIcon', 'M5 12l5 5L20 7')
export const SearchIcon = createIcon(
  'SearchIcon',
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20l-4-4" />
  </>
)
export const HelpIcon = createPath(
  'HelpIcon',
  'M8.5 8.5a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1.2-1.5 2.3v.5M12 19h.01'
)
export const EditIcon = createPath('EditIcon', 'M4 20l1-4.5L16.5 4l3.5 3.5L8.5 19zM14 6.5l3.5 3.5')
export const TrashIcon = createPath(
  'TrashIcon',
  'M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6'
)
export const UnlinkIcon = createPath(
  'UnlinkIcon',
  'M18.8 13.2l1.7-1.7a5 5 0 0 0-7-7l-1.7 1.7M5.2 10.8l-1.7 1.7a5 5 0 0 0 7 7l1.7-1.7M3 3l18 18'
)
export const FitIcon = createPath('FitIcon', 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5')

// --- 状態・表示 ---

export const EyeIcon = createIcon(
  'EyeIcon',
  <>
    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
    <circle cx="12" cy="12" r="3" />
  </>
)
export const EyeOffIcon = createPath(
  'EyeOffIcon',
  'M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24M1 1l22 22'
)
export const LockIcon = createIcon(
  'LockIcon',
  <>
    <rect x="3" y="11" width="18" height="11" rx="2" />
    <path d="M7 11V7a5 5 0 0 1 10 0v4" />
  </>
)
export const UnlockIcon = createIcon(
  'UnlockIcon',
  <>
    <rect x="3" y="11" width="18" height="11" rx="2" />
    <path d="M7 11V7a5 5 0 0 1 9.9-1" />
  </>
)
export const SunIcon = createIcon(
  'SunIcon',
  <>
    <circle cx="12" cy="12" r="5" />
    <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
  </>
)
export const MoonIcon = createPath('MoonIcon', 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z')
export const ChevronRightIcon = createPath('ChevronRightIcon', 'M9 18l6-6-6-6')
export const ChevronDownIcon = createPath('ChevronDownIcon', 'M6 9l6 6 6-6')
export const PanelLeftIcon = createPath(
  'PanelLeftIcon',
  'M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 4v16'
)
export const SlidersIcon = createPath('SlidersIcon', 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4')
export const RotationIcon = createPath('RotationIcon', 'M5 4v16h15M5 12a8 8 0 0 1 8 8')
// 角を結ぶ線の向き（縦と横の比）が変わらないことを示す
export const AspectIcon = createPath('AspectIcon', 'M4 5h16v14H4zM4 19L20 5')
export const CornerIcon = createPath('CornerIcon', 'M4 20v-8a8 8 0 0 1 8-8h8')

// --- 整列・配置 ---

export const AlignLeftIcon = createBars('AlignLeftIcon', 'M4 3v18', [
  [7, 6, 13, 4],
  [7, 14, 8, 4],
])
export const AlignCenterHIcon = createBars('AlignCenterHIcon', 'M12 3v18', [
  [4, 6, 16, 4],
  [7, 14, 10, 4],
])
export const AlignRightIcon = createBars('AlignRightIcon', 'M20 3v18', [
  [4, 6, 13, 4],
  [9, 14, 8, 4],
])
export const AlignTopIcon = createBars('AlignTopIcon', 'M3 4h18', [
  [6, 7, 4, 13],
  [14, 7, 4, 8],
])
export const AlignMiddleVIcon = createBars('AlignMiddleVIcon', 'M3 12h18', [
  [6, 4, 4, 16],
  [14, 7, 4, 10],
])
export const AlignBottomIcon = createBars('AlignBottomIcon', 'M3 20h18', [
  [6, 4, 4, 13],
  [14, 9, 4, 8],
])
export const DistributeHorizontalIcon = createBars('DistributeHorizontalIcon', '', [
  [3, 5, 3, 14],
  [10.5, 5, 3, 14],
  [18, 5, 3, 14],
])
export const DistributeVerticalIcon = createBars('DistributeVerticalIcon', '', [
  [5, 3, 14, 3],
  [5, 10.5, 14, 3],
  [5, 18, 14, 3],
])
export const LayoutFreeIcon = createPath('LayoutFreeIcon', 'M3 4h9v7H3zM16 6h5v5h-5zM9 15h8v5H9z')
export const LayoutRowIcon = createPath('LayoutRowIcon', 'M4 6h6v12H4zM14 6h6v12h-6z')
export const LayoutColumnIcon = createPath('LayoutColumnIcon', 'M6 4h12v6H6zM6 14h12v6H6z')

// --- 文字・線 ---

export const BoldIcon = createPath(
  'BoldIcon',
  'M7 5h5.5a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z'
)
export const TextLeftIcon = createPath('TextLeftIcon', 'M4 6h16M4 12h10M4 18h13')
export const TextCenterIcon = createPath('TextCenterIcon', 'M4 6h16M7 12h10M5.5 18h13')
export const TextRightIcon = createPath('TextRightIcon', 'M4 6h16M10 12h10M7 18h13')
export const SolidLineIcon = createPath('SolidLineIcon', 'M3 12h18')
export const DashedLineIcon = createPath('DashedLineIcon', 'M3 12h3M10.5 12h3M18 12h3')
export const StraightLineIcon = createPath('StraightLineIcon', 'M5 19L19 5')
export const ElbowLineIcon = createPath('ElbowLineIcon', 'M4 18h6a2 2 0 0 0 2-2V8a2 2 0 0 1 2-2h6')
export const HeadNoneIcon = SolidLineIcon
export const HeadEndIcon = createPath('HeadEndIcon', 'M3 12h18M15 6l6 6-6 6')
export const HeadBothIcon = createPath('HeadBothIcon', 'M3 12h18M16 7l5 5-5 5M8 7l-5 5 5 5')
export const EyedropperIcon = createPath(
  'EyedropperIcon',
  'M4 20l1-4 8.5-8.5 3 3L8 19zM12 6l6 6M14.5 5.5l1.8-1.8a2.1 2.1 0 0 1 3 0l1 1a2.1 2.1 0 0 1 0 3l-1.8 1.8'
)
export const CopyIcon = createPath(
  'CopyIcon',
  'M10 8h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM5 16a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1'
)
export const PasteIcon = createPath(
  'PasteIcon',
  'M9 4H6a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-3M9 3h6v3H9zM12 10.5V17M9 14l3 3 3-3'
)
