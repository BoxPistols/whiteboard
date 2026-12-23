import type { Meta, StoryObj } from '@storybook/nextjs'
import { useArgs } from 'storybook/preview-api'
import { PANEL_LABELS } from '@/lib/editor/labels'
import Switch from './Switch'

/** 設定のオン・オフ。名前も含めて、行のどこを押しても切り替わる */
const meta: Meta<typeof Switch> = {
  title: 'UI/Switch',
  component: Switch,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  args: { label: PANEL_LABELS.gridSnap, isOn: true },
  render: function Render(args) {
    const [, update] = useArgs<typeof args>()
    return (
      <div className="w-64">
        <Switch {...args} onChange={(isOn) => update({ isOn })} />
      </div>
    )
  },
}

export default meta
type Story = StoryObj<typeof Switch>

export const On: Story = {}

export const Off: Story = { args: { isOn: false } }
