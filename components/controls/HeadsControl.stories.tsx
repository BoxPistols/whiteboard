import type { Meta, StoryObj } from '@storybook/nextjs'
import { useArgs } from 'storybook/preview-api'
import { openByClick, withFloatingBar } from '@/.storybook/decorators'
import { STYLE_LABELS } from '@/lib/editor/labels'
import HeadsControl from './HeadsControl'

/** 線の矢じりを付ける端。線と矢印は、いつでも互いに変えられる */
const meta: Meta<typeof HeadsControl> = {
  title: 'Controls/HeadsControl',
  component: HeadsControl,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  args: { value: 'end' },
  decorators: [withFloatingBar],
  render: function Render(args) {
    const [, update] = useArgs<typeof args>()
    return <HeadsControl {...args} onChange={(value) => update({ value })} />
  },
  play: openByClick(STYLE_LABELS.heads),
}

export default meta
type Story = StoryObj<typeof HeadsControl>

export const Default: Story = {}

/** 選んだ線ごとに矢じりが違うとき */
export const Mixed: Story = { args: { value: undefined } }
