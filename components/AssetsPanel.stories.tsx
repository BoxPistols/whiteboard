import type { Meta, StoryObj } from '@storybook/nextjs'
import AssetsPanel from './AssetsPanel'
import { withCanvasStore } from '@/.storybook/decorators'
import type { ComponentContent, ComponentDefinition } from '@/lib/components/componentTypes'

interface Look {
  width: number
  height: number
  radius: number
  fill: string
}

const BUTTON: Look = { width: 160, height: 48, radius: 8, fill: '#2563EB' }
const PRESSED: Look = { ...BUTTON, fill: '#1E3A8A' }
const DISABLED: Look = { ...BUTTON, fill: '#A1A1AA' }
const CARD: Look = { width: 200, height: 140, radius: 12, fill: '#FDE68A' }
const AVATAR: Look = { width: 64, height: 64, radius: 32, fill: '#16A34A' }
const SIDEBAR: Look = { width: 60, height: 240, radius: 4, fill: '#F97316' }

// 角丸の四角を1つだけ持つ中身
const contentOf = ({ width, height, radius, fill }: Look): ComponentContent => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="${width}" height="${height}" rx="${radius}" fill="${fill}"/></svg>`
  const rect = { type: 'rect', left: -width / 2, top: -height / 2, width, height, strokeWidth: 0 }
  return {
    width,
    height,
    thumbnail: `data:image/svg+xml,${encodeURIComponent(svg)}`,
    node: {
      type: 'group',
      left: 0,
      top: 0,
      width,
      height,
      strokeWidth: 0,
      objects: [{ ...rect, rx: radius, ry: radius, fill }],
    },
  }
}

const define = (
  name: string,
  look: Look,
  variants: Record<string, Look> = {}
): ComponentDefinition => ({
  ...contentOf(look),
  id: name,
  name,
  version: 1,
  lockAspect: false,
  variants: Object.entries(variants).map(([id, variant]) => ({
    ...contentOf(variant),
    id,
    name: id,
  })),
})

const BASIC = [
  define('サイドバー', SIDEBAR),
  define('アイコン', AVATAR),
  define('カード', CARD),
  define('ボタン', BUTTON),
]
const WITH_VARIANTS = [
  define('カード', CARD),
  define('ボタン', BUTTON, { 押している: PRESSED, 押せない: DISABLED }),
]

const meta: Meta<typeof AssetsPanel> = {
  title: 'Components/AssetsPanel',
  component: AssetsPanel,
  parameters: { layout: 'padded' },
  tags: ['autodocs'],
  render: () => (
    <div className="h-[560px] w-60 border border-line bg-panel text-ink">
      <AssetsPanel />
    </div>
  ),
}

export default meta
type Story = StoryObj<typeof AssetsPanel>

const withComponents = (components: ComponentDefinition[]) =>
  withCanvasStore({ components, componentEdit: null, fabricCanvas: null })

// 部品がまだ無い
export const Empty: Story = { decorators: [withComponents([])] }

export const Default: Story = { decorators: [withComponents(BASIC)] }

// 件数が多いときは、検索欄が出る
export const Many: Story = {
  decorators: [
    withComponents([
      ...BASIC,
      define('とても長い名前を付けた見出しの部品', { ...BUTTON, width: 240 }),
      define('Header', { ...BUTTON, width: 320, fill: '#7C3AED' }),
      define('入力欄', { ...BUTTON, fill: '#0891B2' }),
      define('一覧の行', { ...BUTTON, width: 280, fill: '#DB2777' }),
    ]),
  ],
}

// 絵の左上に種類の数を出し、「…」からどの見た目を置くかを選べる
export const WithVariants: Story = { decorators: [withComponents(WITH_VARIANTS)] }
