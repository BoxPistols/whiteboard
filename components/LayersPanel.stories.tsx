import type { Meta, StoryObj } from '@storybook/nextjs'
import { withCanvasStore } from '@/.storybook/decorators'
import type { Layer } from '@/types'
import LayersPanel from './LayersPanel'

const createLayer = (name: string, type: Layer['type'], rest: Partial<Layer> = {}): Layer => ({
  id: name,
  name,
  visible: true,
  locked: false,
  objectId: name,
  type,
  ...rest,
})

const EVERY_TYPE: Layer[] = [
  createLayer('会議のメモ', 'STICKY'),
  createLayer('とても長い名前は、途中から「…」になる', 'TEXT'),
  createLayer('長方形 1', 'RECTANGLE'),
  createLayer('円 1', 'ELLIPSE', { locked: true }),
  createLayer('ひし形 1', 'POLYGON', { visible: false }),
  createLayer('矢印 1', 'ARROW', { locked: true, visible: false }),
  createLayer('線 1', 'LINE'),
  createLayer('ペン 1', 'VECTOR'),
  createLayer('ボタン', 'INSTANCE'),
]

const NESTED: Layer[] = [
  createLayer('ログイン画面', 'SECTION'),
  createLayer('見出し', 'TEXT', { parentId: 'ログイン画面' }),
  createLayer('入力欄', 'GROUP', { parentId: 'ログイン画面' }),
  createLayer('項目名', 'TEXT', { parentId: '入力欄' }),
  createLayer('枠', 'RECTANGLE', { parentId: '入力欄' }),
  createLayer('フォルダ 1', 'FRAME'),
  createLayer('案A', 'STICKY', { parentId: 'フォルダ 1' }),
  createLayer('案B', 'STICKY', { parentId: 'フォルダ 1' }),
  createLayer('閉じたグループ', 'GROUP', { expanded: false }),
  createLayer('中の四角', 'RECTANGLE', { parentId: '閉じたグループ' }),
]

const MANY_COUNT = 500
const MANY = Array.from({ length: MANY_COUNT }, (_, i) =>
  createLayer(`長方形 ${MANY_COUNT - i}`, 'RECTANGLE')
)

const withLayers = (layers: Layer[], selectedLayerIds: string[] = []) => [
  withCanvasStore({ layers, selectedLayerIds, hoveredObjectId: null, fabricCanvas: null }),
]

// どの story も同じストアを使うため、1ページに並べる docs（autodocs）は作らない
const meta: Meta<typeof LayersPanel> = {
  title: 'Components/LayersPanel',
  component: LayersPanel,
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="h-[400px] w-60 border-r border-line bg-panel">
        <Story />
      </div>
    ),
  ],
}

export default meta
type Story = StoryObj<typeof LayersPanel>

export const Empty: Story = { decorators: withLayers([]) }

// 種類ごとのアイコンと、ロック中・非表示の見え方
export const EveryType: Story = { decorators: withLayers(EVERY_TYPE, ['長方形 1']) }

// 入れ物を選ぶと、中の行も薄く色が付く
export const Nested: Story = { decorators: withLayers(NESTED, ['入力欄']) }

export const Many: Story = { decorators: withLayers(MANY) }
