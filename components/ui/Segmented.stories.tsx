import type { Meta, StoryObj } from '@storybook/nextjs'
import { useArgs } from 'storybook/preview-api'
import { TEXT_ALIGN_OPTIONS } from '@/components/controls/TextControls'
import { STYLE_LABELS } from '@/lib/editor/labels'
import Segmented from './Segmented'

const SIZE_OPTIONS = [
  { value: 14, label: '小' },
  { value: 20, label: '中' },
  { value: 32, label: '大' },
]

/** 並んだ選択肢から1つを選ぶ切り替え */
const meta: Meta<typeof Segmented> = {
  title: 'UI/Segmented',
  component: Segmented,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  args: { label: STYLE_LABELS.textAlign, options: TEXT_ALIGN_OPTIONS, value: 'left' },
  argTypes: { options: { control: false } },
  render: function Render(args) {
    const [, update] = useArgs<typeof args>()
    return <Segmented {...args} onChange={(value) => update({ value })} />
  },
}

export default meta
type Story = StoryObj<typeof Segmented>

export const Icons: Story = {}

export const Text: Story = {
  args: { label: STYLE_LABELS.textSize, options: SIZE_OPTIONS, value: 20 },
}

/** 選んだ要素ごとに値が違うときは、どれも選ばれていない見た目になる */
export const Mixed: Story = { args: { value: undefined } }
