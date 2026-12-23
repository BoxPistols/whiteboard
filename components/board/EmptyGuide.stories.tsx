import type { Meta, StoryObj } from '@storybook/nextjs'
import { ownFrame, withBoard, withCanvasStore } from '@/.storybook/decorators'
import EmptyGuide from './EmptyGuide'

/** 何も置いていないボードの中央に出す案内。押すと、その場に最初の要素が置かれて、案内は消える */
const meta: Meta<typeof EmptyGuide> = {
  title: 'Board/EmptyGuide',
  component: EmptyGuide,
  parameters: { layout: 'fullscreen', docs: { story: ownFrame('420px') } },
  tags: ['autodocs'],
  decorators: [
    withBoard,
    withCanvasStore({ pagesInitialized: true, layers: [], selectedTool: 'select' }),
  ],
}

export default meta
type Story = StoryObj<typeof EmptyGuide>

export const Default: Story = {}
