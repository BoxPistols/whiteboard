import type { Meta, StoryObj } from '@storybook/nextjs'
import TokensPanel from './TokensPanel'
import { useCanvasStore } from '@/lib/store'
import { BINDABLE_PROPS, createEmptyTokensData } from '@/lib/tokens/tokenConstants'

const meta: Meta<typeof TokensPanel> = {
  title: 'Components/TokensPanel',
  component: TokensPanel,
  parameters: {
    layout: 'fullscreen',
    // 状態を1か所に持つため、説明のページでは1つずつ別の枠に描く
    docs: { story: { inline: false, height: 720 } },
  },
  tags: ['autodocs'],
  decorators: [
    (Story) => (
      <div className="h-screen w-60 border-r border-line bg-panel text-ink">
        <Story />
      </div>
    ),
  ],
  beforeEach: ({ globals }) =>
    useCanvasStore.setState({
      tokensData: createEmptyTokensData(),
      selectedObjectProps: null,
      // 値はボードの明暗で変わるため、ツールバーの切り替えにそろえる
      theme: globals.darkMode === 'dark' ? 'dark' : 'light',
    }),
}

export default meta
type Story = StoryObj<typeof TokensPanel>

// 1つも無いとき
export const Empty: Story = {}

// 基本セットがあり、何も選んでいないとき。行を押すと編集の小窓が開く
export const StarterSet: Story = {
  beforeEach: () => useCanvasStore.getState().addStarterTokens(),
}

// 四角を選んでいるとき。使っているトークンに印が付く
export const WithSelection: Story = {
  beforeEach: () => {
    useCanvasStore.getState().addStarterTokens()
    const { tokens } = useCanvasStore.getState().tokensData
    const idOf = (name: string) => tokens.find((token) => token.name === name)?.id ?? ''
    useCanvasStore.setState({
      selectedObjectProps: {
        fill: '#2563eb',
        stroke: '#1e40af',
        textFill: '#ffffff',
        strokeWidth: 2,
        cornerRadius: 8,
        fontSize: 16,
        bindable: [...BINDABLE_PROPS],
        tokenRefs: { fill: idOf('color/primary'), cornerRadius: idOf('radius/md') },
      },
    })
  },
}
