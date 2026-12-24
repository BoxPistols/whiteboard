import { useState, type ComponentProps } from 'react'
import type { Meta, StoryObj } from '@storybook/nextjs'
import { openByClick } from '@/.storybook/decorators'
import { PANEL_LABELS } from '@/lib/editor/labels'
import Button from './Button'
import Dialog from './Dialog'
import Segmented from './Segmented'

const OPEN_LABEL = '開く'
const TABS = [
  { value: 'usage', label: '使い方' },
  { value: 'keys', label: 'キー操作' },
]
const PARAGRAPH = '背景を押すか、Esc を押すと閉じます。閉じると、開いたときのボタンに戻ります。'

type DialogArgs = ComponentProps<typeof Dialog>

function Opener(args: DialogArgs) {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <>
      <Button onClick={() => setIsOpen(true)}>{OPEN_LABEL}</Button>
      {isOpen && <Dialog {...args} onClose={() => setIsOpen(false)} />}
    </>
  )
}

/** ボードの操作を止めて開く画面。狭い端末では、画面いっぱいに出る */
const meta: Meta<typeof Dialog> = {
  title: 'UI/Dialog',
  component: Dialog,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  args: { title: '使い方とキー操作', children: <p>{PARAGRAPH}</p>, className: 'max-w-md' },
  argTypes: {
    children: { control: false },
    header: { control: false },
    footer: { control: false },
  },
  render: (args) => <Opener {...args} />,
  play: openByClick(OPEN_LABEL),
}

export default meta
type Story = StoryObj<typeof Dialog>

export const Default: Story = {}

/** 切り替えは見出しの下に、ボタンは下端に固定する。中身が長いときは、間だけが動く */
export const WithHeaderAndFooter: Story = {
  args: {
    header: (
      <div className="px-3 pb-2">
        <Segmented label="表示" options={TABS} value="usage" onChange={() => undefined} />
      </div>
    ),
    footer: <Button variant="primary">{PANEL_LABELS.done}</Button>,
    children: (
      <div className="space-y-3">
        {Array.from({ length: 12 }, (_, i) => (
          <p key={i}>{PARAGRAPH}</p>
        ))}
      </div>
    ),
  },
}
