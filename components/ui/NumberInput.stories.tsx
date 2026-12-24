import type { Meta, StoryObj } from '@storybook/nextjs'
import { useArgs } from 'storybook/preview-api'
import { RotationIcon } from '@/components/icons'
import { PANEL_LABELS } from '@/lib/editor/labels'
import NumberInput from './NumberInput'

/** 数値の入力欄。「120*2」のような式も使え、↑↓で1ずつ、Shift を押しながらで10ずつ変わる */
const meta: Meta<typeof NumberInput> = {
  title: 'UI/NumberInput',
  component: NumberInput,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  args: { label: PANEL_LABELS.width, value: 120, className: 'w-32' },
  argTypes: { mark: { control: false } },
  render: function Render(args) {
    const [, update] = useArgs<typeof args>()
    return <NumberInput {...args} onChange={(value) => update({ value })} />
  },
}

export default meta
type Story = StoryObj<typeof NumberInput>

export const Default: Story = {}

/** 何の値かを、短い記号やアイコンで左に添える */
export const WithMark: Story = {
  args: { label: PANEL_LABELS.rotation, value: 45, mark: <RotationIcon size={14} /> },
}

/** 単位は右に添える。範囲を超えた値は、端の値になる */
export const WithUnit: Story = {
  args: { label: PANEL_LABELS.opacity, value: 80, unit: '%', min: 0, max: 100 },
}

/** 選んだ要素ごとに値が違うとき。数を入れると、すべてその値にそろう */
export const Mixed: Story = { args: { value: undefined } }

export const Disabled: Story = { args: { isDisabled: true } }
