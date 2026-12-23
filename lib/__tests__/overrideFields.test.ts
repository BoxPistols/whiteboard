import { describe, expect, it, vi } from 'vitest'
import { childrenOf, setupComponentBoard } from '@/tests/componentBoard'
import { listEditableNodes } from '../components/nodePaths'
import { readOverrideFields } from '../components/overrideFields'
import { rebuildInstance } from '../components/instance'
import type { SerializedObject } from '../editor/objectGraph'
import { setLabel } from '../label/shapeLabel'
import { useCanvasStore } from '../store'

vi.mock('../storage', () => ({
  savePagesToDB: vi.fn().mockResolvedValue(undefined),
  loadPagesFromDB: vi.fn().mockResolvedValue(null),
  onSaveStatusChange: vi.fn(),
  saveLibraryRecord: vi.fn().mockResolvedValue(undefined),
  loadLibraryRecord: vi.fn().mockResolvedValue(null),
}))

const RED = '#ff0000'
const BLUE = '#0000ff'
const store = () => useCanvasStore.getState()
const board = setupComponentBoard()

const groupOf = (...objects: SerializedObject[]): SerializedObject => ({
  type: 'group',
  objects: objects.map((o, i) => ({ ...o, data: { nodeId: `n${i}`, ...o.data } })),
})
const labelsOf = (node: SerializedObject) =>
  readOverrideFields(node, null).map(({ label, colors, text }) => ({
    colors: colors.map((color) => `${label}${color.label}`),
    text,
  }))

describe('「ここだけ変える」の一覧', () => {
  it('種類ごとに、変えられる色と文字だけを出す', () => {
    const label = { text: '送信', fontSize: 16, align: 'center' as const }
    const node = groupOf(
      { type: 'rect', fill: '#fff', stroke: '#111', strokeWidth: 2, data: { label } },
      { type: 'ellipse', fill: '#fff', stroke: '#111', strokeWidth: 0 },
      { type: 'polygon', fill: 'transparent', stroke: '#111', strokeWidth: 2 },
      { type: 'path', fill: '#111', stroke: '#111', strokeWidth: 2, data: { type: 'arrow' } },
      { type: 'path', fill: '', stroke: '#111', strokeWidth: 2 },
      { type: 'textbox', text: '説明', fill: '#111' }
    )
    expect(labelsOf(node)).toEqual([
      { colors: ['長方形の塗り', '長方形の線', '長方形の文字の色'], text: '送信' },
      { colors: ['円の塗り'], text: undefined },
      { colors: ['図形の線'], text: undefined },
      { colors: ['矢印の色'], text: undefined },
      { colors: ['ペンの色'], text: undefined },
      { colors: ['文字の色'], text: '説明' },
    ])
  })

  it('画像・何も見えていない図形・隠した要素のように、変えられるものが無い要素は出さない', () => {
    const node = groupOf(
      { type: 'image', fill: 'rgb(0,0,0)', stroke: null, strokeWidth: 0 },
      { type: 'rect', fill: 'transparent', stroke: '#111', strokeWidth: 0 },
      { type: 'rect', fill: '#fff', strokeWidth: 0, visible: false },
      { type: 'rect', fill: '#fff', strokeWidth: 0 }
    )
    expect(labelsOf(node)).toEqual([{ colors: ['長方形の塗り'], text: undefined }])
  })

  it('見本の色は、トークンの値を変えた後も、ボードに置いた実物と同じになる', async () => {
    const id = store().createToken('color', { value: BLUE })
    const card = board.shape('card', { left: 0, top: 0, width: 100, height: 50 })
    card.set({ fill: BLUE })
    card.data = { ...card.data, tokenRefs: { fill: id } }
    const definition = await board.create('card')
    const placed = board.active()
    const swatch = () => readOverrideFields(definition.node, placed)[0].colors[0].value
    expect(swatch()).toBe(BLUE)
    store().updateToken(id, { values: { light: RED } })
    await store().syncCanvasInstances()
    expect(childrenOf(placed)[0].fill).toBe(RED)
    expect(swatch()).toBe(RED)
  })

  it('透明にした後も、元に戻せるよう、その色を出したままにする', async () => {
    board.shape('card', { left: 0, top: 0, width: 100, height: 50 })
    const definition = await board.create('card')
    await store().setInstanceOverride(board.key(definition), { fill: 'transparent' })
    const [{ colors }] = readOverrideFields(definition.node, board.active())
    expect(colors).toMatchObject([{ key: 'fill', value: 'transparent' }])
  })
})

describe('置いた先で変えた、線と文字の色', () => {
  it('元の部品を直しても残り、変えていない塗りは付いてくる', async () => {
    const card = board.shape('card', { left: 0, top: 0, width: 100, height: 50 })
    card.set({ strokeWidth: 2 })
    setLabel(card, { text: '送信', fill: '#111111', baseFill: '#111111', baseTheme: 'light' })
    card.data = { ...card.data, tokenRefs: { textFill: 'token', fontSize: 'size' } }
    const definition = await board.create('card')
    const placed = board.active()
    const [nodeKey] = listEditableNodes(definition.node).map(({ key }) => key)
    await store().setInstanceOverride(nodeKey, { stroke: RED })
    await store().setInstanceOverride(nodeKey, { textFill: BLUE })
    const height = childrenOf(placed)[0].height

    const [node] = definition.node.objects!
    await rebuildInstance(placed, {
      ...definition,
      node: {
        ...definition.node,
        objects: [{ ...node, fill: '#eeeeee', data: { ...node.data, baseFill: '#eeeeee' } }],
      },
    })
    const [rebuilt] = childrenOf(placed)
    expect([rebuilt.fill, rebuilt.stroke, rebuilt.height]).toEqual(['#eeeeee', RED, height])
    expect(rebuilt.data?.label).toMatchObject({ text: '送信', fill: BLUE })
    // トークンの反映では変えず、明暗では、選んだときの明るさをもとに変える
    expect([rebuilt.data?.strokeTone, rebuilt.data?.label?.baseTheme]).toEqual(['light', 'light'])
    expect(rebuilt.data?.tokenRefs).toEqual({ fontSize: 'size' })
  })

  it('背景と本文が別の要素だった頃の上書きは、付箋の文字と、その色として開く', async () => {
    const note = board.shape('note', { left: 0, top: 0, width: 200, height: 200 })
    note.data = { ...note.data, type: 'sticky' }
    setLabel(note, { text: 'もと', legacyNodeId: 'old-text' })
    const definition = await board.create('note')
    const placed = board.active()
    const nodeKey = board.key(definition)
    const overrides = {
      [nodeKey]: { fill: '#fef3b5' },
      'old-text': { text: '前に書いた文', fill: RED },
    }
    await rebuildInstance(placed, definition, { overrides })
    const read = () => childrenOf(placed).map(({ fill, data }) => [fill, data?.label?.text])
    expect(read()).toEqual([['#fef3b5', '前に書いた文']])
    expect(childrenOf(placed)[0].data?.label?.fill).toBe(RED)

    // 開いた後に書き換えたら、組み直しても、前に書いた文へは戻らない
    await store().setInstanceOverride(nodeKey, { text: '新しい文' })
    await rebuildInstance(placed, definition)
    expect(read()).toEqual([['#fef3b5', '新しい文']])
    expect(childrenOf(placed)[0].data?.label?.fill).toBe(RED)
  })
})
