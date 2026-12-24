import type { Meta, StoryObj } from '@storybook/nextjs'
import {
  AlignBottomIcon,
  AlignCenterHIcon,
  AlignLeftIcon,
  AlignMiddleVIcon,
  AlignRightIcon,
  AlignTopIcon,
} from '@/components/icons'
import { STYLE_LABELS } from '@/lib/editor/labels'
import IconButton from './IconButton'
import ScrollRow from './ScrollRow'

const BUTTONS = [
  { label: STYLE_LABELS.alignLeft, Icon: AlignLeftIcon },
  { label: STYLE_LABELS.alignCenter, Icon: AlignCenterHIcon },
  { label: STYLE_LABELS.alignRight, Icon: AlignRightIcon },
  { label: STYLE_LABELS.alignTop, Icon: AlignTopIcon },
  { label: STYLE_LABELS.alignMiddle, Icon: AlignMiddleVIcon },
  { label: STYLE_LABELS.alignBottom, Icon: AlignBottomIcon },
]

/** 横に並べた操作。入りきらないときは横に送れて、続きのある側の端に矢印が出る */
const meta: Meta<typeof ScrollRow> = {
  title: 'UI/ScrollRow',
  component: ScrollRow,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  args: {
    children: BUTTONS.map(({ label, Icon }) => (
      <IconButton key={label} label={label}>
        <Icon size={18} />
      </IconButton>
    )),
  },
  argTypes: { children: { control: false } },
}

export default meta
type Story = StoryObj<typeof ScrollRow>

/** 入りきるときは、ふつうに並ぶ */
export const Fits: Story = {}

/** スマホの幅など、入りきらないとき */
export const Overflowing: Story = {
  decorators: [
    (Story) => (
      <div className="flex w-32 rounded-lg border border-line p-1">
        <Story />
      </div>
    ),
  ],
}
