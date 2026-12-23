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

// スマホなどの狭い画面。移動は2本指でできるため、手のひらなどを省く
export const Narrow: Story = { args: { isRoomy: false } }
