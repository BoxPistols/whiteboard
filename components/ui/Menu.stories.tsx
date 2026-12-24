import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/nextjs'
import { openByClick } from '@/.storybook/decorators'
import { MoreIcon } from '@/components/icons'
import { EDITOR_LABELS, STYLE_LABELS, THEME_LABELS } from '@/lib/editor/labels'
import { BASIC_SWATCHES } from '@/lib/editor/swatches'
import Menu, { type MenuItem } from './Menu'
import MenuButton from './MenuButton'

const EDIT_GROUPS: MenuItem[][] = [
  [
    { id: 'copy', label: 'コピー', shortcut: 'Ctrl+C' },
    { id: 'paste', label: '貼り付け', shortcut: 'Ctrl+V', isDisabled: true },
    { id: 'duplicate', label: '複製', shortcut: 'Ctrl+D' },
  ],
  [{ id: 'delete', label: '削除', shortcut: 'Delete', isDanger: true }],
]
const CHECK_GROUPS: MenuItem[][] = [
  [
    { id: 'grid', label: 'グリッドを表示', isChecked: true },
    { id: 'snap', label: 'グリッドに合わせて置く', isChecked: false },
  ],
]
const RADIO_GROUPS: MenuItem[][] = [
  Object.entries(THEME_LABELS).map(([id, label]) => ({
    id,
    label,
    isRadio: true,
    isChecked: id === 'system',
  })),
]
const COLOR_GROUPS: MenuItem[][] = [
  BASIC_SWATCHES.slice(14, 19).map(({ name, value }, i) => ({
    id: value,
    label: name,
    color: value,
    isChecked: i === 0,
  })),
]
const RIGHT_CLICK_HERE = '右クリックで開く'

interface OpenedMenuProps {
  groups: MenuItem[][]
}

function OpenedMenu({ groups }: OpenedMenuProps) {
  return (
    <MenuButton label={STYLE_LABELS.more} getGroups={() => groups} onSelect={() => undefined}>
      <MoreIcon />
    </MenuButton>
  )
}

/** 押した場所や、ボタンのそばに開くメニュー。矢印キーで項目を移り、Enter で選び、Esc で閉じる */
const meta: Meta<typeof Menu> = {
  title: 'UI/Menu',
  component: Menu,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  play: openByClick(STYLE_LABELS.more),
}

export default meta
type Story = StoryObj<typeof Menu>

/** 似た操作ごとに線で分ける。いま使えない項目は、消さずに薄くする */
export const Default: Story = { render: () => <OpenedMenu groups={EDIT_GROUPS} /> }

/** オン・オフのある項目には、いまの状態を印で示す */
export const Checks: Story = { render: () => <OpenedMenu groups={CHECK_GROUPS} /> }

/** どれか1つだけを選ぶ項目にも、選んでいるものに印を付ける */
export const Radios: Story = { render: () => <OpenedMenu groups={RADIO_GROUPS} /> }

/** 色を選ぶときは、名前の前に見本を出す */
export const Colors: Story = { render: () => <OpenedMenu groups={COLOR_GROUPS} /> }

/** 右クリックした場所に開く */
export const AtPointer: Story = {
  render: function Render() {
    const [at, setAt] = useState<{ x: number; y: number } | null>(null)
    return (
      <>
        <div
          onContextMenu={(e) => {
            e.preventDefault()
            setAt({ x: e.clientX, y: e.clientY })
          }}
          className="flex h-40 w-80 items-center justify-center rounded-lg border border-line text-sm text-sub"
        >
          {RIGHT_CLICK_HERE}
        </div>
        {at && (
          <Menu
            key={`${at.x},${at.y}`}
            label={EDITOR_LABELS.boardMenu}
            at={at}
            groups={EDIT_GROUPS}
            onSelect={() => undefined}
            onClose={() => setAt(null)}
          />
        )}
      </>
    )
  },
  play: async ({ canvas, userEvent }) => {
    const target = canvas.getByText(RIGHT_CLICK_HERE)
    const { left, top } = target.getBoundingClientRect()
    await userEvent.pointer({
      target,
      keys: '[MouseRight]',
      coords: { clientX: left + 40, clientY: top + 40 },
    })
  },
}
