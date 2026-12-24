import type { Meta, StoryObj } from '@storybook/nextjs'
import { withCanvasStore } from '@/.storybook/decorators'
import { applyCustomKeys, DEFAULT_SHORTCUTS } from '@/lib/shortcuts'
import ShortcutsModal from './ShortcutsModal'

const meta: Meta<typeof ShortcutsModal> = {
  title: 'Components/ShortcutsModal',
  component: ShortcutsModal,
  parameters: {
    layout: 'fullscreen',
    // 画面いっぱいに開くため、説明のページでは1つずつ別の枠に入れる
    docs: { story: { inline: false, height: '800px' } },
  },
  tags: ['autodocs'],
}

export default meta
type Story = StoryObj<typeof ShortcutsModal>

export const Default: Story = {
  decorators: [withCanvasStore({ showShortcutsModal: true, shortcuts: DEFAULT_SHORTCUTS })],
}

// キーを変えてあるとき。変えたキーに色が付き、はじめに戻すボタンが出る
export const Changed: Story = {
  decorators: [
    withCanvasStore({
      showShortcutsModal: true,
      shortcuts: applyCustomKeys([
        { id: 'tool-rectangle', customKey: 'j', modifiers: {} },
        { id: 'edit-duplicate', customKey: 'j', modifiers: { meta: true } },
      ]),
    }),
  ],
}
