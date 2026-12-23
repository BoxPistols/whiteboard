import type { Meta, StoryObj } from '@storybook/nextjs'
import AlignmentPanel from './AlignmentPanel'

const meta: Meta<typeof AlignmentPanel> = {
  title: 'Components/AlignmentPanel',
  component: AlignmentPanel,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  args: { canDistribute: true, onAlign: () => undefined },
}

export default meta
type Story = StoryObj<typeof AlignmentPanel>

export const Default: Story = {}

// 2つだけ選んでいるときは、等間隔に並べる操作を使えない
export const TwoObjects: Story = { args: { canDistribute: false } }
