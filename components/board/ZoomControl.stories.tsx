import type { Meta, StoryObj } from '@storybook/nextjs'
import { ownFrame, openByClick, withBoard, withFloatingBar } from '@/.storybook/decorators'
import { ZOOM_LABELS } from '@/lib/editor/labels'
import ZoomControl from './ZoomControl'

/** 表示の大きさ。両端のボタンで段階的に、真ん中を押すと数でも変えられる */
const meta: Meta<typeof ZoomControl> = {
  title: 'Board/ZoomControl',
  component: ZoomControl,
  parameters: { layout: 'fullscreen', docs: { story: ownFrame('240px') } },
  tags: ['autodocs'],
  decorators: [
    withFloatingBar,
    // 小窓が上に開くため、アプリと同じように下端に置く
    (Story) => (
      <div className="absolute inset-x-0 bottom-3 flex justify-center">
        <Story />
      </div>
    ),
    withBoard,
  ],
}

export default meta
type Story = StoryObj<typeof ZoomControl>

export const Default: Story = { parameters: { docs: { story: ownFrame('120px') } } }

/** 何も選んでいない間は「選択範囲を表示」を使えない */
export const Opened: Story = { play: openByClick(ZOOM_LABELS.menu) }
