import type { Meta, StoryObj } from '@storybook/nextjs'
import { withCanvasStore } from '@/.storybook/decorators'
import type { ComponentDefinition } from '@/lib/components/componentTypes'
import { MULTI_SELECTION_ID } from '@/lib/editor/objectProps'
import { STICKY_COLORS } from '@/lib/editor/sticky'
import { DEFAULT_LAYOUT } from '@/lib/frames/frames'
import {
  LIGHT_CANVAS_BG,
  useCanvasStore,
  type CanvasStore,
  type ObjectProperties,
} from '@/lib/store'
import { createEmptyTokensData, DEFAULT_COLLECTION_ID } from '@/lib/tokens/tokenConstants'
import type { Layer } from '@/types'
import PropertiesPanel from './PropertiesPanel'

const OBJECT_ID = 'object'
const TOKEN_ID = 'primary'

// どの種類の要素にもある、位置と大きさ
const PLACEMENT: ObjectProperties = {
  left: 120,
  top: 80,
  width: 200,
  height: 120,
  angle: 0,
  opacity: 1,
}
const STROKE: ObjectProperties = { stroke: '#1B4C94', strokeWidth: 2, isDashed: false }
const TEXT: ObjectProperties = {
  fontSize: 20,
  textFill: '#2C2C2F',
  textAlign: 'center',
  bold: false,
}

const createContent = (fill: string) => ({
  width: 160,
  height: 48,
  thumbnail: '',
  node: {
    type: 'group',
    objects: [
      {
        type: 'rect',
        fill,
        data: { nodeId: 'base', label: { text: '保存', fontSize: 16, align: 'center' as const } },
      },
    ],
  },
})
const BUTTON: ComponentDefinition = {
  id: 'button',
  name: 'ボタン',
  version: 1,
  lockAspect: false,
  ...createContent('#2E7DE1'),
  variants: [{ id: 'quiet', name: '控えめ', ...createContent('#D6D6D9') }],
}

const patchProps = (patch: ObjectProperties) =>
  useCanvasStore.setState((s) => ({
    selectedObjectProps: {
      ...s.selectedObjectProps,
      ...patch,
      mixed: s.selectedObjectProps?.mixed?.filter((key) => !(key in patch)),
    },
  }))

// ボードが無いため、変えた値はパネルの表示だけに戻す
const HANDLERS: Partial<CanvasStore> = {
  updateObjectProperty: (key, value) => patchProps({ [key]: value }),
  setLockAspect: (lockAspect) => patchProps({ lockAspect }),
  setFrameLayout: (patch) => {
    const { layout } = useCanvasStore.getState().selectedObjectProps ?? {}
    patchProps({ layout: patch && { ...DEFAULT_LAYOUT, ...layout, ...patch } })
  },
}

const createLayer = (name: string, type: Layer['type']): Layer => ({
  id: 'layer',
  objectId: OBJECT_ID,
  name,
  type,
  visible: true,
  locked: false,
})

// 要素を1つ選んでいる状態
const withSelected = (layer: Layer, props: ObjectProperties, state: Partial<CanvasStore> = {}) => [
  withCanvasStore({
    ...HANDLERS,
    layers: [layer],
    selectedObjectId: OBJECT_ID,
    selectedObjectProps: props,
    ...state,
  }),
]

/** 選んだ要素の詳しい設定。要素の種類に合わせて、意味のある項目だけを出す */
const meta: Meta<typeof PropertiesPanel> = {
  title: 'Components/PropertiesPanel',
  component: PropertiesPanel,
  // 画面の状態（store）が story ごとに違い、1ページに並べられないため、説明のページは作らない
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story) => (
      <div className="ml-auto h-dvh w-72 border-l border-line bg-panel">
        <Story />
      </div>
    ),
  ],
}

export default meta
type Story = StoryObj<typeof PropertiesPanel>

/** 何も選んでいないときは、ボード全体の設定を出す */
export const Board: Story = {
  decorators: [
    withCanvasStore({
      selectedObjectId: null,
      selectedObjectProps: null,
      canvasBackground: LIGHT_CANVAS_BG,
    }),
  ],
}

export const Shape: Story = {
  decorators: withSelected(createLayer('長方形 1', 'RECTANGLE'), {
    kind: 'shape',
    ...PLACEMENT,
    fill: '#C7E0FB',
    ...STROKE,
    ...TEXT,
    cornerRadius: 8,
  }),
}

/** 値をトークンに結び付けると、見出しの横にトークンの名前が出る */
export const BoundToToken: Story = {
  decorators: withSelected(
    createLayer('長方形 1', 'RECTANGLE'),
    {
      kind: 'shape',
      ...PLACEMENT,
      fill: '#1B4C94',
      ...STROKE,
      ...TEXT,
      textFill: '#FFFFFF',
      cornerRadius: 8,
      tokenRefs: { fill: TOKEN_ID },
    },
    {
      tokensData: {
        ...createEmptyTokensData(),
        tokens: [
          {
            id: TOKEN_ID,
            name: 'color/primary',
            collectionId: DEFAULT_COLLECTION_ID,
            type: 'color',
            values: { light: '#1B4C94', dark: '#C7E0FB' },
          },
        ],
      },
    }
  ),
}

/** 付箋の色は、文字が読める7色から選ぶ */
export const Sticky: Story = {
  decorators: withSelected(createLayer('打ち合わせのメモ', 'STICKY'), {
    kind: 'sticky',
    ...PLACEMENT,
    width: 180,
    height: 180,
    fill: STICKY_COLORS[0].value,
    ...TEXT,
  }),
}

/** 線は、大きさの代わりに長さを出す */
export const Arrow: Story = {
  decorators: withSelected(createLayer('矢印 1', 'ARROW'), {
    kind: 'linear',
    isLinear: true,
    ...PLACEMENT,
    height: undefined,
    ...STROKE,
    heads: 'end',
    lineShape: 'straight',
  }),
}

export const Text: Story = {
  decorators: withSelected(createLayer('見出し', 'TEXT'), {
    kind: 'text',
    ...PLACEMENT,
    height: 30,
    ...TEXT,
    bold: true,
    textAlign: 'left',
  }),
}

/** フレームは、中身の並べ方も決められる */
export const Frame: Story = {
  decorators: withSelected(createLayer('フレーム 1', 'SECTION'), {
    kind: 'frame',
    ...PLACEMENT,
    width: 390,
    height: 240,
    fill: '#FFFFFF',
    ...STROKE,
    stroke: '#D6D6D9',
    strokeWidth: 1,
    cornerRadius: 0,
    layout: DEFAULT_LAYOUT,
  }),
}

/** 部品は、中の要素の色と文字を、ここだけ変えられる */
export const Instance: Story = {
  decorators: withSelected(
    createLayer('ボタン', 'INSTANCE'),
    {
      kind: 'instance',
      ...PLACEMENT,
      width: BUTTON.width,
      height: BUTTON.height,
      componentId: BUTTON.id,
    },
    { components: [BUTTON] }
  ),
}

/** 複数を選んでいるとき。値が違う項目は「混在」と示し、数を入れるとすべてそろう */
export const Multiple: Story = {
  decorators: [
    withCanvasStore({
      ...HANDLERS,
      selectedObjectId: MULTI_SELECTION_ID,
      selectedObjectProps: {
        kind: 'mixed',
        count: 3,
        fill: '#C7E0FB',
        ...STROKE,
        ...TEXT,
        opacity: 1,
        mixed: ['fill', 'strokeWidth', 'fontSize', 'textAlign'],
      },
    }),
  ],
}
