import type { Meta, StoryObj } from '@storybook/nextjs'
import Toolbar from './Toolbar'

const meta: Meta<typeof Toolbar> = {
  title: 'Components/Toolbar',
  component: Toolbar,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  args: { isRoomy: true },
}

export default meta
type Story = StoryObj<typeof Toolbar>

export const Default: Story = {}

// 指の端末と狭い窓。拡大縮小を省き、幅が足りなければ手のひらも省く（移動は2本指でできる）
export const Narrow: Story = { args: { isRoomy: false } }
