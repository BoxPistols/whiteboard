import type { Meta, StoryObj } from '@storybook/nextjs'
import { useArgs } from 'storybook/preview-api'
import { PAGE_LABELS, PANEL_LABELS } from '@/lib/editor/labels'
import TextInput from './TextInput'

/** 文字の入力欄。Enter か、欄を離れたときに確定し、Esc で元に戻る */
const meta: Meta<typeof TextInput> = {
  title: 'UI/TextInput',
  component: TextInput,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  args: { label: PAGE_LABELS.rename, value: 'トップページ' },
  render: function Render(args) {
    const [, update] = useArgs<typeof args>()
    return (
      <div className="w-64">
        <TextInput {...args} onCommit={(value) => update({ value })} />
      </div>
    )
  },
}

export default meta
type Story = StoryObj<typeof TextInput>

export const Default: Story = {}

/** 何も書いていない間は、書くことの例を薄く見せる */
export const Placeholder: Story = {
  args: { label: PANEL_LABELS.notes, value: '', placeholder: PANEL_LABELS.notesHint },
}

/** 複数行。Enter は改行になり、⌘Enter（Ctrl+Enter）か、欄を離れたときに確定する */
export const Multiline: Story = {
  args: { label: PANEL_LABELS.notes, value: '見出しを決める\n写真を選ぶ', isMultiline: true },
}
