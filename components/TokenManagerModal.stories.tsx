import type { Meta, StoryObj } from '@storybook/nextjs'
import TokenManagerModal from './TokenManagerModal'
import { useCanvasStore } from '@/lib/store'
import { createEmptyTokensData } from '@/lib/tokens/tokenConstants'

const meta: Meta<typeof TokenManagerModal> = {
  title: 'Components/TokenManagerModal',
  component: TokenManagerModal,
  parameters: {
    layout: 'fullscreen',
    // 画面全体に重ねて出すため、説明のページでは別の枠に描く
    docs: { story: { inline: false, height: 720 } },
  },
  tags: ['autodocs'],
  beforeEach: () =>
    useCanvasStore.setState({ tokensData: createEmptyTokensData(), showTokenManager: true }),
}

export default meta
type Story = StoryObj<typeof TokenManagerModal>

// 基本セットがあるとき
export const Open: Story = {
  beforeEach: () => useCanvasStore.getState().addStarterTokens(),
}

// 1つも無いとき
export const Empty: Story = {}
