import type { Meta, StoryObj } from '@storybook/nextjs'
import { BoldIcon, UndoIcon } from '@/components/icons'
import { STYLE_LABELS } from '@/lib/editor/labels'
import IconButton from './IconButton'

const SIZES = ['sm', 'md', 'lg'] as const
const TONES = ['soft', 'solid'] as const

/** アイコンだけのボタン。マウスを重ねるか、キー操作で移ると、名前とキーが出る */
const meta: Meta<typeof IconButton> = {
  title: 'UI/IconButton',
  component: IconButton,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  args: { label: STYLE_LABELS.bold, children: <BoldIcon size={18} /> },
  argTypes: { children: { control: false } },
}

export default meta
type Story = StoryObj<typeof IconButton>

export const Default: Story = {}

/** 小（区画の見出しの横など）・中（操作バー）・大（ツールバー）。指で操作する端末では、どれも 44px になる */
export const Sizes: Story = {
  render: (args) => (
    <div className="flex items-center gap-2">
      {SIZES.map((size) => (
        <IconButton key={size} {...args} size={size} isActive />
      ))}
    </div>
  ),
}

/** オンのときの見た目。淡いほうは設定の切り替え、濃いほうはツールのように1つだけ選ぶもの */
export const Active: Story = {
  render: (args) => (
    <div className="flex items-center gap-2">
      {TONES.map((tone) => (
        <IconButton key={tone} {...args} tone={tone} isActive />
      ))}
    </div>
  ),
}

export const Disabled: Story = { args: { disabled: true } }

/** 説明（Tooltip）。キーがあれば、名前の横に添える */
export const WithTooltip: Story = {
  args: { label: '元に戻す', shortcut: 'Ctrl+Z', children: <UndoIcon size={18} /> },
  play: async ({ userEvent }) => {
    await userEvent.tab()
  },
}
