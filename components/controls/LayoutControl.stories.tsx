import { useEffect, useState } from 'react'
import type { Meta, StoryObj } from '@storybook/nextjs'
import { ownFrame, withFloatingBar } from '@/.storybook/decorators'
import { DEFAULT_LAYOUT } from '@/lib/frames/frames'
import type { FrameLayout } from '@/lib/frames/frameTypes'
import { useCanvasStore } from '@/lib/store'
import LayoutControl from './LayoutControl'

interface FrameOwnerProps {
  layout: FrameLayout | null
}

// 選んだフレームの代わり。変えた並べ方を受け取って、そのまま戻す
function FrameOwner({ layout: initial }: FrameOwnerProps) {
  const [layout, setLayout] = useState(initial)
  useEffect(() => {
    useCanvasStore.setState({
      setFrameLayout: (patch) =>
        setLayout((current) => patch && { ...DEFAULT_LAYOUT, ...current, ...patch }),
    })
  }, [])
  return <LayoutControl layout={layout} />
}

/** フレームの中身を、自由に置くか、自動で並べるか。フレームの操作バーに出る */
const meta: Meta<typeof LayoutControl> = {
  title: 'Controls/LayoutControl',
  component: LayoutControl,
  parameters: { layout: 'centered', docs: { story: ownFrame('120px') } },
  tags: ['autodocs'],
  decorators: [withFloatingBar],
  render: (args) => <FrameOwner {...args} />,
}

export default meta
type Story = StoryObj<typeof LayoutControl>

/** 自由に置くとき */
export const Free: Story = { args: { layout: null } }

/** 自動で並べているときは、間隔も変えられる */
export const Row: Story = { args: { layout: DEFAULT_LAYOUT } }
