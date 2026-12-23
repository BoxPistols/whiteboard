import type { Meta, StoryObj } from '@storybook/nextjs'
import { PlusIcon } from '@/components/icons'
import { PAGE_LABELS, PANEL_LABELS } from '@/lib/editor/labels'
import Button from './Button'

/** 文字のボタン。アイコンだけのボタンには IconButton を使う */
const meta: Meta<typeof Button> = {
  title: 'UI/Button',
  component: Button,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  args: { children: PANEL_LABELS.done },
  argTypes: { children: { control: false } },
}

export default meta
type Story = StoryObj<typeof Button>

/** その場面でいちばん使ってほしい操作。1つの画面に1つだけ置く */
export const Primary: Story = { args: { variant: 'primary' } }

/** 指定が無いときの見た目 */
export const Outline: Story = { args: { variant: 'outline' } }

/** 一覧やメニューの中など、枠があると騒がしい所で使う */
export const Ghost: Story = { args: { variant: 'ghost' } }

/** 文の中に添える操作。枠が無くても、押せることを色で伝える */
export const Link: Story = { args: { variant: 'link' } }

/** 消す操作 */
export const Danger: Story = { args: { variant: 'danger', children: PAGE_LABELS.remove } }

export const Disabled: Story = { args: { variant: 'primary', disabled: true } }

/** アイコンは 16px にして、名前の前に置く */
export const WithIcon: Story = {
  args: {
    children: (
      <>
        <PlusIcon size={16} />
        {PAGE_LABELS.add}
      </>
    ),
  },
}
