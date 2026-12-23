import { useState } from 'react'
import type { Meta, StoryObj } from '@storybook/nextjs'
import { openByClick } from '@/.storybook/decorators'
import { MoreIcon, SlidersIcon } from '@/components/icons'
import { PANEL_LABELS, STYLE_LABELS } from '@/lib/editor/labels'
import MenuButton from './MenuButton'
import NumberInput from './NumberInput'
import Popover from './Popover'
import PopoverButton from './PopoverButton'

function WidthInput() {
  const [width, setWidth] = useState(2)
  return (
    <NumberInput
      label={PANEL_LABELS.strokeWidth}
      mark={STYLE_LABELS.lineWidth}
      value={width}
      onChange={setWidth}
      min={0}
    />
  )
}

/** ボタンのそばに開く小窓。外側を押すか Esc で閉じる。開いている間も、ボードは操作できる */
const meta: Meta<typeof Popover> = {
  title: 'UI/Popover',
  component: Popover,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  play: openByClick(STYLE_LABELS.lineStyle),
}

export default meta
type Story = StoryObj<typeof Popover>

/** 画面の端で入りきらないときは、反対側に開く */
export const Default: Story = {
  render: () => (
    <PopoverButton label={STYLE_LABELS.lineStyle} face={<SlidersIcon />}>
      <WidthInput />
    </PopoverButton>
  ),
}

/** 小窓の中から、さらにメニューを開ける。Esc は、手前のものから1つずつ閉じる */
export const Nested: Story = {
  render: () => (
    <PopoverButton label={STYLE_LABELS.lineStyle} face={<SlidersIcon />}>
      <div className="flex items-center gap-1.5">
        <WidthInput />
        <MenuButton
          label={STYLE_LABELS.more}
          getGroups={() => [
            [
              { id: 'solid', label: STYLE_LABELS.solid, isChecked: true },
              { id: 'dashed', label: STYLE_LABELS.dashed, isChecked: false },
            ],
          ]}
          onSelect={() => undefined}
        >
          <MoreIcon />
        </MenuButton>
      </div>
    </PopoverButton>
  ),
}
