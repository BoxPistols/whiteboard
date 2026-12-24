import type { Meta, StoryObj } from '@storybook/nextjs'
import { useArgs } from 'storybook/preview-api'
import { withCanvasStore } from '@/.storybook/decorators'
import { FLOATING_CLASS } from '@/components/ui/styles'
import { STICKY_COLORS } from '@/lib/editor/sticky'
import { createEmptyTokensData, DEFAULT_COLLECTION_ID } from '@/lib/tokens/tokenConstants'
import type { DesignToken, TokensData } from '@/lib/tokens/tokenTypes'
import ColorPicker from './ColorPicker'

const createToken = (id: string, name: string, light: string, dark: string): DesignToken => ({
  id,
  name,
  collectionId: DEFAULT_COLLECTION_ID,
  type: 'color',
  values: { light, dark },
})
const TOKENS_DATA: TokensData = {
  ...createEmptyTokensData(),
  tokens: [
    createToken('primary', 'color/primary', '#1B4C94', '#C7E0FB'),
    createToken('success', 'color/success', '#1B6638', '#CDEBCB'),
    createToken('danger', 'color/danger', '#9F1F27', '#FBD0CE'),
  ],
}

/** 色を選ぶ小窓の中身。見本・最近使った色・トークン・細かい指定を1枚に収める */
const meta: Meta<typeof ColorPicker> = {
  title: 'Color/ColorPicker',
  component: ColorPicker,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  args: { value: '#2E7DE1' },
  render: function Render(args) {
    const [, update] = useArgs<typeof args>()
    return (
      <div className={`rounded-lg p-3 ${FLOATING_CLASS}`}>
        <ColorPicker
          {...args}
          onChange={(value) => update({ value, boundTokenId: undefined })}
          onTokenSelect={args.onTokenSelect && ((id) => update({ boundTokenId: id }))}
        />
      </div>
    )
  },
}

export default meta
type Story = StoryObj<typeof ColorPicker>

export const Basic: Story = {}

/** 付箋では、黒い文字が読める付箋の色だけを見せる */
export const Sticky: Story = {
  args: { variant: 'sticky', value: STICKY_COLORS[0].value },
}

/** 名前を付けた色（トークン）も選べるとき。色は、画面の明るさに合わせて変わる */
export const WithTokens: Story = {
  args: { onTokenSelect: () => undefined, boundTokenId: 'primary', value: '#1B4C94' },
  decorators: [withCanvasStore({ tokensData: TOKENS_DATA })],
}

/** 選んだ要素ごとに色が違うとき */
export const Mixed: Story = { args: { value: undefined } }

/** 半分透けた色。見本を押しても、透け具合は変わらない */
export const Translucent: Story = { args: { value: 'rgba(46, 125, 225, 0.5)' } }
