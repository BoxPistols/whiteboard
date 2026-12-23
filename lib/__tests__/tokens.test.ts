import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { fabric } from 'fabric'
import { selectObjects } from '../editor/objectGraph'
import { readSelectionProps } from '../editor/objectProps'
import { getSceneBox, unionBoxes } from '../geometry/absolute'
import { applyResize, captureGeometry, type GeometrySnapshot } from '../geometry/resize'
import { applyCurrentStyles } from '../slices/componentHelpers'
import { LIGHT_CANVAS_BG } from '../slices/themeSlice'
import { useCanvasStore } from '../store'
import { canUseToken } from '../tokens/canUseToken'
import { releaseScaledRefs } from '../tokens/releaseScaledRefs'
import {
  BINDABLE_PROPS,
  createEmptyTokensData,
  TOKENS_STORAGE_KEY,
  MODE_LIGHT,
  MODE_DARK,
} from '../tokens/tokenConstants'
import { usageOf } from '../tokens/tokenNames'
import { withoutRemoved } from '../tokens/visibleTokens'

// tokensSlice の回帰テスト。合成済みストア経由で CRUD・永続化・サニタイズロードを検証。
// localStorage は tests/setup.ts が beforeEach で Map バックのモックに差し替える。

const reset = () => {
  useCanvasStore.setState({ tokensData: createEmptyTokensData(), tokensVersion: 0 })
}

describe('TokensSlice', () => {
  beforeEach(reset)

  it('初期状態は既定コレクション1件 + light/dark モード + トークン0件', () => {
    const { tokensData } = useCanvasStore.getState()
    expect(tokensData.version).toBe(1)
    expect(tokensData.collections).toHaveLength(1)
    expect(tokensData.modes.map((m) => m.id)).toEqual([MODE_LIGHT, MODE_DARK])
    expect(tokensData.tokens).toHaveLength(0)
  })

  it('addToken は全モードに値をシードし version を bump、localStorage に保存', () => {
    const collectionId = useCanvasStore.getState().tokensData.collections[0].id
    useCanvasStore.getState().addToken({ name: 'brand/primary', collectionId, type: 'color' })

    const { tokensData, tokensVersion } = useCanvasStore.getState()
    expect(tokensData.tokens).toHaveLength(1)
    const tok = tokensData.tokens[0]
    expect(tok.name).toBe('brand/primary')
    expect(Object.keys(tok.values).sort()).toEqual([MODE_DARK, MODE_LIGHT].sort())
    expect(tokensVersion).toBe(1)

    const saved = JSON.parse(localStorage.getItem(TOKENS_STORAGE_KEY)!)
    expect(saved.tokens[0].name).toBe('brand/primary')
  })

  it('addToken は明示 values を尊重する', () => {
    const collectionId = useCanvasStore.getState().tokensData.collections[0].id
    useCanvasStore.getState().addToken({
      name: 'c',
      collectionId,
      type: 'color',
      values: { [MODE_LIGHT]: '#fff', [MODE_DARK]: '#000' },
    })
    const tok = useCanvasStore.getState().tokensData.tokens[0]
    expect(tok.values[MODE_LIGHT]).toBe('#fff')
    expect(tok.values[MODE_DARK]).toBe('#000')
  })

  it('updateToken は値を更新する', () => {
    const collectionId = useCanvasStore.getState().tokensData.collections[0].id
    useCanvasStore.getState().addToken({ name: 'c', collectionId, type: 'color' })
    const id = useCanvasStore.getState().tokensData.tokens[0].id
    useCanvasStore.getState().updateToken(id, {
      name: 'renamed',
      values: { [MODE_LIGHT]: '#123456', [MODE_DARK]: '#222' },
    })
    const tok = useCanvasStore.getState().tokensData.tokens[0]
    expect(tok.name).toBe('renamed')
    expect(tok.values[MODE_LIGHT]).toBe('#123456')
  })

  it('removeToken はトークンを一覧から消し、使っていた要素のために値は残す', () => {
    const collectionId = useCanvasStore.getState().tokensData.collections[0].id
    useCanvasStore.getState().addToken({ name: 'c', collectionId, type: 'color' })
    const id = useCanvasStore.getState().tokensData.tokens[0].id
    useCanvasStore.getState().removeToken(id)
    const { tokensData } = useCanvasStore.getState()
    expect(withoutRemoved(tokensData).tokens).toHaveLength(0)
    expect(tokensData.tokens).toMatchObject([{ id, isRemoved: true, values: { light: '#6B7280' } }])
  })

  it('removeCollection は配下トークンもまとめて削除する', () => {
    const { addCollection } = useCanvasStore.getState()
    addCollection('Spacing')
    const spacing = useCanvasStore
      .getState()
      .tokensData.collections.find((c) => c.name === 'Spacing')!
    useCanvasStore.getState().addToken({ name: 's-1', collectionId: spacing.id, type: 'dimension' })
    expect(useCanvasStore.getState().tokensData.tokens).toHaveLength(1)

    useCanvasStore.getState().removeCollection(spacing.id)
    const visible = withoutRemoved(useCanvasStore.getState().tokensData)
    expect(visible.collections.find((c) => c.id === spacing.id)).toBeUndefined()
    expect(visible.tokens).toHaveLength(0)
  })

  it('addMode は全コレクションへモードを足し、各トークンに値をシードする', () => {
    const collectionId = useCanvasStore.getState().tokensData.collections[0].id
    useCanvasStore.getState().addToken({
      name: 'c',
      collectionId,
      type: 'color',
      values: { [MODE_LIGHT]: '#abc', [MODE_DARK]: '#def' },
    })
    useCanvasStore.getState().addMode('High Contrast')

    const { tokensData } = useCanvasStore.getState()
    expect(tokensData.modes).toHaveLength(3)
    const newMode = tokensData.modes[2]
    // 全コレクションが新モードを保持
    expect(tokensData.collections.every((c) => c.modeIds.includes(newMode.id))).toBe(true)
    // トークンに新モードの値がシードされる（先頭モードの値をコピー）
    expect(tokensData.tokens[0].values[newMode.id]).toBe('#abc')
  })

  it('removeMode は一覧から消すが、最後の1モードは保護する', () => {
    const collectionId = useCanvasStore.getState().tokensData.collections[0].id
    useCanvasStore.getState().addToken({ name: 'c', collectionId, type: 'color' })
    useCanvasStore.getState().removeMode(MODE_DARK)

    const modeIds = () =>
      withoutRemoved(useCanvasStore.getState().tokensData).modes.map((m) => m.id)
    expect(modeIds()).toEqual([MODE_LIGHT])

    // 最後の1モードは消えない
    useCanvasStore.getState().removeMode(MODE_LIGHT)
    expect(modeIds()).toEqual([MODE_LIGHT])
  })

  it('loadSavedTokens は妥当な保存値を復元する', () => {
    const collectionId = useCanvasStore.getState().tokensData.collections[0].id
    useCanvasStore.getState().addToken({ name: 'persisted', collectionId, type: 'color' })
    // ストアをリセットしてからロード
    reset()
    expect(useCanvasStore.getState().tokensData.tokens).toHaveLength(0)
    useCanvasStore.getState().loadSavedTokens()
    expect(useCanvasStore.getState().tokensData.tokens[0].name).toBe('persisted')
  })

  it('loadSavedTokens は壊れた/バージョン不一致の保存値を無視する', () => {
    localStorage.setItem(TOKENS_STORAGE_KEY, JSON.stringify({ version: 999, foo: 'bar' }))
    useCanvasStore.getState().loadSavedTokens()
    // 既定の空データのまま（壊れた値で上書きしない）
    expect(useCanvasStore.getState().tokensData.collections).toHaveLength(1)

    localStorage.setItem(TOKENS_STORAGE_KEY, 'not-json{')
    useCanvasStore.getState().loadSavedTokens()
    expect(useCanvasStore.getState().tokensData.collections).toHaveLength(1)
  })
})

describe('トークンの名前', () => {
  const store = () => useCanvasStore.getState()
  const names = () => store().tokensData.tokens.map((t) => t.name)
  const add = (name: string, collectionId = 'default') =>
    store().addToken({ name, collectionId, type: 'color' })
  beforeEach(reset)

  it('同じコレクションの中では、重なった名前に番号を付ける', () => {
    add('brand')
    add('brand')
    add('brand')
    const other = store().addCollection('別')
    add('brand', other)
    expect(names()).toEqual(['brand', 'brand-2', 'brand-3', 'brand'])
  })

  it('改名でも重ならないようにし、自分と同じ名前では番号を付けない', () => {
    const a = add('a')
    const b = add('b')
    store().updateToken(b, { name: 'a' })
    expect(names()).toEqual(['a', 'a-2'])
    store().updateToken(a, { name: 'a' })
    expect(names()).toEqual(['a', 'a-2'])
  })

  it('前後の空白と空の区切りを除き、空の名前では変えない', () => {
    const id = add(' brand / primary ')
    expect(names()).toEqual(['brand/primary'])
    store().updateToken(id, { name: '//$new//' })
    expect(names()).toEqual(['new'])
    store().updateToken(id, { name: ' / ' })
    expect(names()).toEqual(['new'])
  })

  it('コレクションの名前も重ならず、空にできない', () => {
    const first = store().addCollection('余白')
    const second = store().addCollection('余白')
    const nameOf = (id: string) => store().tokensData.collections.find((c) => c.id === id)?.name
    expect([nameOf(first), nameOf(second)]).toEqual(['余白', '余白-2'])
    store().renameCollection(second, '  ')
    expect(nameOf(second)).toBe('余白-2')
    store().renameCollection(second, ' 角丸 ')
    expect(nameOf(second)).toBe('角丸')
    // はじめからあるコレクションは、画面には「基本」と出ている
    store().renameCollection(second, '基本')
    expect(nameOf(second)).toBe('基本-2')
  })

  it('用途は、色なら種類で、大きさなら名前の先頭かコレクションの名前で決める', () => {
    const usage = (name: string, type: 'color' | 'dimension', collection?: string) =>
      usageOf({ name, type }, collection)?.id
    expect(usage('brand/primary', 'color')).toBe('color')
    expect(usage('radius/md', 'dimension')).toBe('radius')
    expect(usage('md', 'dimension', 'Radius')).toBe('radius')
    expect(usage('spacing/md', 'dimension')).toBeUndefined()
    // 名前が color/ でも、大きさは色として使えない
    expect(usage('color/md', 'dimension')).toBeUndefined()
  })
})

describe('トークンの作成', () => {
  const store = () => useCanvasStore.getState()
  const last = () => store().tokensData.tokens.at(-1)!
  beforeEach(reset)

  it('用途に合った名前と値で作り、番号は使われていないものを選ぶ', () => {
    store().createToken('font')
    expect(last()).toMatchObject({
      name: 'font/custom-1',
      type: 'dimension',
      values: { light: 20 },
    })
    store().createToken('color', { value: '#112233' })
    store().createToken('color')
    expect(last().name).toBe('color/custom-2')
    expect(store().tokensData.tokens[1].values).toEqual({ light: '#112233', dark: '#112233' })
  })

  it('コレクションが1つも無ければ、作り直してから入れる', () => {
    store().removeCollection('default')
    store().createToken('radius')
    const { collections } = store().tokensData
    expect(collections).toHaveLength(1)
    expect(last().collectionId).toBe(collections[0].id)
  })
})

describe('保存されたトークンの読み込み', () => {
  it('以前の版で消されたモードと、重なった名前・空の名前を直す', () => {
    const token = (id: string, name: string) => ({
      id,
      name,
      collectionId: 'default',
      type: 'color',
      values: { dark: '#000000' },
    })
    localStorage.setItem(
      TOKENS_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        modes: [{ id: 'dark', name: 'Dark' }],
        collections: [{ id: 'default', name: 'Default', modeIds: ['dark'] }],
        tokens: [token('1', 'new-token'), token('2', 'new-token'), token('3', '')],
      })
    )
    useCanvasStore.getState().loadSavedTokens()
    const { modes, collections, tokens } = useCanvasStore.getState().tokensData
    expect(modes.map((m) => m.id)).toEqual(['light', 'dark'])
    expect(collections[0].modeIds).toEqual(['light', 'dark'])
    expect(tokens.map((t) => t.name)).toEqual(['new-token', 'new-token-2', '名前なし'])
    expect(tokens[0].values).toEqual({ light: '#000000', dark: '#000000' })
  })

  it('壊れたものだけを除き、残りは使える', () => {
    const token = { id: '1', name: 'color/ok', collectionId: 'c', type: 'color' }
    const data = {
      version: 1,
      modes: [{ id: 'light', name: 'Light' }, null],
      collections: [{ id: 'c', name: 'ブランド' }, { id: 3 }],
      tokens: [
        { ...token, values: { light: '#123456' } },
        null,
        token,
        { ...token, id: '2', values: {} },
        { ...token, id: '3', type: 'shadow', values: { light: '0 0 4px' } },
        { ...token, id: '4', values: { light: { hex: '#123456' } } },
      ],
    }
    const names = () => useCanvasStore.getState().tokensData.tokens.map((t) => t.name)

    reset()
    localStorage.setItem(TOKENS_STORAGE_KEY, JSON.stringify(data))
    useCanvasStore.getState().loadSavedTokens()
    expect(names()).toEqual(['color/ok'])

    // ボードのファイルを読み込んだときも、残りのページの取り込みを止めない
    reset()
    useCanvasStore.getState().mergeTokens(data)
    expect(names()).toEqual(['color/ok'])
    expect(useCanvasStore.getState().tokensData.collections.map((c) => c.name)).toEqual([
      'Default',
      'ブランド',
    ])
  })
})

describe('要素との結び付き', () => {
  const store = () => useCanvasStore.getState()
  const shape = (data = {}) =>
    new fabric.Rect({ width: 100, height: 50, fill: '#111111', strokeWidth: 2, rx: 6, data })
  let canvas: fabric.Canvas
  let unsubscribe: () => void

  beforeEach(() => {
    reset()
    // jsdom には 2D 描画が無いため、描画だけを無効にする
    canvas = new fabric.Canvas(null, { width: 800, height: 600 })
    canvas.renderAll = () => canvas
    canvas.requestRenderAll = () => canvas
    useCanvasStore.setState({
      fabricCanvas: canvas,
      theme: 'light',
      canvasBackground: LIGHT_CANVAS_BG,
    })
    // 画面と同じく、トークンが変わったらボードへ反映する
    unsubscribe = useCanvasStore.subscribe((state, previous) => {
      if (state.tokensVersion !== previous.tokensVersion) {
        applyCurrentStyles(useCanvasStore.getState, canvas)
      }
    })
  })
  afterEach(() => {
    unsubscribe()
    useCanvasStore.setState({ fabricCanvas: null, selectedObjectProps: null })
  })

  const select = (...objects: fabric.Object[]) => {
    canvas.add(...objects)
    canvas.setActiveObject(
      objects.length > 1 ? new fabric.ActiveSelection(objects, { canvas }) : objects[0]
    )
    store().updateObjectProperty('opacity', 1)
  }

  it('いまの値から作り、そのまま結び付けて ID を返す', () => {
    const rect = shape({ id: 'a' })
    select(rect)
    const id = store().createTokenFromSelection('cornerRadius')!
    expect(store().tokensData.tokens[0]).toMatchObject({
      id,
      name: 'radius/custom-1',
      values: { light: 6, dark: 6 },
    })
    expect(rect.data?.tokenRefs).toEqual({ cornerRadius: id })
    // 線や図形に無い項目からは作らない
    select(new fabric.Line([0, 0, 10, 10], { stroke: '#000000', data: { id: 'b' } }))
    expect(store().createTokenFromSelection('fill')).toBeUndefined()
  })

  it('画面に出している値が古くても、ボードにある値から作る', () => {
    const rect = shape({ id: 'a' })
    select(rect)
    // 選んだまま明暗を切り替えると、ボードの色だけが変わる
    rect.set('fill', '#eeeeee')
    expect(store().selectedObjectProps?.fill).toBe('#111111')
    store().createTokenFromSelection('fill')
    expect(store().tokensData.tokens[0].values.light).toBe('#eeeeee')
    expect(rect.fill).toBe('#eeeeee')
  })

  it('値を変えると、使っている要素と、選択中の表示が変わる', () => {
    const rect = shape({ id: 'a' })
    select(rect)
    const id = store().createTokenFromSelection('fill')!
    store().updateToken(id, { values: { light: '#ff0000', dark: '#00ff00' } })
    expect(rect.fill).toBe('#ff0000')
    expect(store().selectedObjectProps?.fill).toBe('#ff0000')
  })

  it('大きさが変わる値でも、並べたフレームの間隔と、まとめて選んだ枠が合う', () => {
    const lines = [0, 40].map(
      (y, i) =>
        new fabric.Line([0, y, 100, y], {
          stroke: '#000000',
          strokeWidth: 2,
          data: { id: `line-${i}` },
        })
    )
    store().insertObjects(lines)
    store().frameSelection()
    store().setFrameLayout({ direction: 'column', gap: 10 })
    selectObjects(canvas, lines)
    const id = store().createTokenFromSelection('strokeWidth')!
    store().updateToken(id, { values: { light: 30, dark: 30 } })
    const [upper, lower] = lines.map(getSceneBox)
    expect(upper.height).toBeCloseTo(30)
    expect(lower.top - (upper.top + upper.height)).toBeCloseTo(10)
    const selected = getSceneBox(canvas.getActiveObject()!)
    const union = unionBoxes([upper, lower])
    expect(selected.height).toBeCloseTo(union.height)
    expect(selected.top).toBeCloseTo(union.top)
  })

  it('並べたフレームの中のグループを開いている間は、出してある中身を並べ直さない', () => {
    const rects = [0, 60].map((top, i) => shape({ id: `rect-${i}` }).set({ top }))
    store().insertObjects(rects)
    store().groupSelection()
    const group = canvas.getActiveObject()!
    store().insertObjects([shape({ id: 'other' }).set({ left: 200 })])
    selectObjects(canvas, canvas.getObjects())
    store().frameSelection()
    store().setFrameLayout({ direction: 'row' })
    store().enterGroup(group)
    const before = rects.map(getSceneBox)
    store().createToken('color')
    expect(rects.map(getSceneBox)).toEqual(before)
    store().exitAllGroups()
  })

  it('グループの中の線に当てて太くなっても、グループの枠に収まる', () => {
    const lines = [0, 40].map(
      (y) => new fabric.Line([0, y, 100, y], { stroke: '#000000', strokeWidth: 2 })
    )
    const group = new fabric.Group(lines, { data: { id: 'group' } })
    select(group)
    const id = store().createToken('border')
    store().updateToken(id, { values: { light: 30, dark: 30 } })
    store().bindObjectProperty('strokeWidth', id)
    expect(getSceneBox(group).height).toBeCloseTo(70)
  })

  it('付箋には、塗りのトークンを結び付けない', () => {
    const rect = shape({ id: 'a' })
    const note = shape({ id: 'b', type: 'sticky' })
    select(rect, note)
    const id = store().createToken('color')
    store().bindObjectProperty('fill', id)
    expect(rect.data?.tokenRefs).toEqual({ fill: id })
    expect(note.data?.tokenRefs).toBeUndefined()
    expect(note.fill).toBe('#111111')
    // 以前の版で結び付いていた付箋からも、外せる
    note.data = { ...note.data, tokenRefs: { fill: id } }
    store().unbindObjectProperty('fill')
    expect([rect, note].map((o) => o.data?.tokenRefs)).toEqual([{}, {}])
  })

  it('種類が合わなくなったトークンは、要素の値を変えない', () => {
    const rect = shape({ id: 'a' })
    select(rect)
    const id = store().createTokenFromSelection('fill')!
    store().updateToken(id, { type: 'dimension', values: { light: 0, dark: 0 } })
    expect(rect.fill).toBe('#111111')
  })

  it('複数選択では、その項目を持つすべての要素が同じトークンのときだけ、結び付きを返す', () => {
    const rects = [shape({ id: 'a' }), shape({ id: 'b' })]
    const circle = new fabric.Circle({ radius: 20, fill: '#222222', data: { id: 'c' } })
    select(...rects, circle)
    const fill = store().createTokenFromSelection('fill')!
    // 角丸は四角にしか無い
    const radius = store().createTokenFromSelection('cornerRadius')!
    expect(store().selectedObjectProps?.tokenRefs).toEqual({ fill, cornerRadius: radius })
    rects[0].data = { ...rects[0].data, tokenRefs: { cornerRadius: radius } }
    store().updateObjectProperty('opacity', 0.5)
    expect(store().selectedObjectProps?.tokenRefs).toEqual({ cornerRadius: radius })
    store().unbindObjectProperty('cornerRadius')
    expect(rects.map((rect) => rect.data?.tokenRefs?.cornerRadius)).toEqual([undefined, undefined])
  })
})

describe('拡大縮小と、トークンとの結び付き', () => {
  const REFS = { fill: 'color', strokeWidth: 'border', cornerRadius: 'radius' }
  const shape = () =>
    new fabric.Rect({ width: 100, height: 50, strokeWidth: 2, rx: 6, data: { tokenRefs: REFS } })
  const origin = { point: { x: 0, y: 0 }, originX: 'left', originY: 'top' } as const
  const resize = (obj: fabric.Object, mode: 'resize' | 'scale'): GeometrySnapshot => {
    const before = captureGeometry(obj)
    applyResize(before, 2, 2, mode, origin)
    releaseScaledRefs(before)
    return before
  }

  it('線や角丸も一緒に拡大したときは、値の変わった項目だけが外れる', () => {
    const rect = shape()
    resize(rect, 'scale')
    expect(rect.strokeWidth).toBe(4)
    expect(rect.data?.tokenRefs).toEqual({ fill: 'color' })
  })

  it('大きさだけを変えたときは、外れない', () => {
    const rect = shape()
    resize(rect, 'resize')
    expect(rect.strokeWidth).toBe(2)
    expect(rect.data?.tokenRefs).toEqual(REFS)
  })

  it('グループでは中の要素も外れ、部品の中身は外れない', () => {
    const rect = shape()
    resize(new fabric.Group([rect]), 'scale')
    expect(rect.data?.tokenRefs).toEqual({ fill: 'color' })
    const inner = shape()
    resize(new fabric.Group([inner], { data: { type: 'instance' } }), 'scale')
    expect(inner.data?.tokenRefs).toEqual(REFS)
  })
})

describe('canUseToken', () => {
  it('その項目を持つ要素にだけ使え、部品と付箋の色には使えない', () => {
    const usable = (obj: fabric.Object) =>
      BINDABLE_PROPS.filter((prop) => canUseToken(readSelectionProps(obj), prop))
    const rect = (type?: string) => new fabric.Rect({ data: { id: 'a', type } })
    expect(canUseToken(null, 'fill')).toBe(false)
    expect(usable(rect())).toEqual([...BINDABLE_PROPS])
    expect(usable(rect('sticky'))).toEqual(['textFill', 'fontSize'])
    expect(usable(new fabric.Group([rect()], { data: { type: 'instance' } }))).toEqual([])
    expect(usable(new fabric.Group([rect('sticky')]))).toEqual(['textFill', 'fontSize'])
  })
})
