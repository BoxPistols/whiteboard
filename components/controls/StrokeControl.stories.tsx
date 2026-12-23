import type { Meta, StoryObj } from '@storybook/nextjs'
import { useArgs } from 'storybook/preview-api'
import { openByClick, withFloatingBar } from '@/.storybook/decorators'
import { STYLE_LABELS } from '@/lib/editor/labels'
import StrokeControl from './StrokeControl'

/** 線の太さと、実線・破線、線の形。選んだ要素の操作バーに出る */
const meta: Meta<typeof StrokeControl> = {
  title: 'Controls/StrokeControl',
  component: StrokeControl,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  args: { value: 2, isDashed: false },
  decorators: [withFloatingBar],
  render: function Render(args) {
    const [, update] = useArgs<typeof args>()
    return (
      <StrokeControl
        {...args}
        onChange={(value) => update({ value })}
        onDashedChange={(isDashed) => update({ isDashed })}
        onShapeChange={(shape) => update({ shape })}
      />
    )
  },
  play: openByClick(STYLE_LABELS.lineStyle),
}

export default meta
type Story = StoryObj<typeof StrokeControl>

export const Default: Story = {}

export const Dashed: Story = { args: { value: 4, isDashed: true } }

/** 線・矢印では、まっすぐ・かぎ形も選べる */
export const Line: Story = { args: { hasShape: true, shape: 'elbow' } }

/** 選んだ要素ごとに太さや種類が違うとき */
export const Mixed: Story = { args: { value: undefined, isDashed: undefined } }
