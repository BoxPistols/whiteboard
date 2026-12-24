import type { Meta, StoryObj } from '@storybook/nextjs'
import { UnlinkIcon } from '@/components/icons'
import { PANEL_LABELS } from '@/lib/editor/labels'
import IconButton from './IconButton'
import NumberInput from './NumberInput'
import PanelSection from './PanelSection'

const SIZE_INPUTS = (
  <div className="grid grid-cols-2 gap-1.5">
    <NumberInput label={PANEL_LABELS.width} mark="W" value={200} onChange={() => undefined} />
    <NumberInput label={PANEL_LABELS.height} mark="H" value={120} onChange={() => undefined} />
  </div>
)

/** パネルの1区画。見出しと中身をまとめ、次の区画とは線で分ける */
const meta: Meta<typeof PanelSection> = {
  title: 'UI/PanelSection',
  component: PanelSection,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  args: { title: PANEL_LABELS.position, children: SIZE_INPUTS },
  argTypes: { children: { control: false }, action: { control: false } },
  decorators: [
    (Story) => (
      <div className="w-72 border border-line bg-panel">
        <Story />
      </div>
    ),
  ],
}

export default meta
type Story = StoryObj<typeof PanelSection>

export const Default: Story = {}

/** 区画全体に効く操作は、見出しの右端に置く */
export const WithAction: Story = {
  args: {
    action: (
      <IconButton label={PANEL_LABELS.lockAspect} size="sm" tipAlign="end">
        <UnlinkIcon size={16} />
      </IconButton>
    ),
  },
}

/** 続けて並べたとき */
export const Stacked: Story = {
  render: (args) => (
    <>
      <PanelSection {...args} />
      <PanelSection title={PANEL_LABELS.notes}>
        <p className="text-sm">{PANEL_LABELS.notesHint}</p>
      </PanelSection>
    </>
  ),
}
