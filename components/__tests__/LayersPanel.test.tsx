import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fabric } from 'fabric'
import LayersPanel from '../LayersPanel'
import { DRAG_GRIP_ATTRIBUTE } from '@/lib/dom/dragGesture'
import { trackPointer } from '@/lib/dom/pointer'
import { EDITOR_LABELS, LAYER_LABELS, LAYER_MENU_LABELS } from '@/lib/editor/labels'
import { useCanvasStore } from '@/lib/store'
import { createDrag } from '@/tests/drag'
import type { Layer } from '@/types'

describe('LayersPanel', () => {
  beforeEach(() => {
    // Reset store state before each test
    useCanvasStore.setState({
      selectedTool: 'select',
      selectedObjectId: null,
      layers: [],
      zoom: 100,
      fabricCanvas: null,
      selectedObjectProps: null,
      clipboard: null,
      pages: [{ id: 'page-1', name: 'Page 1', canvasData: null, layers: [] }],
      currentPageId: 'page-1',
    })
  })

  it('renders the layer tree with its name', () => {
    render(<LayersPanel />)
    expect(screen.getByRole('tree', { name: 'レイヤー' })).toBeInTheDocument()
  })

  it('displays "No layers" when empty', () => {
    render(<LayersPanel />)
    expect(screen.getByText('レイヤーがありません')).toBeInTheDocument()
  })

  it('displays layers when they exist', () => {
    const layers: Layer[] = [
      {
        id: 'layer-1',
        name: 'Rectangle 1',
        visible: true,
        locked: false,
        objectId: 'obj-1',
        type: 'RECTANGLE',
      },
      {
        id: 'layer-2',
        name: 'Circle 1',
        visible: true,
        locked: false,
        objectId: 'obj-2',
        type: 'ELLIPSE',
      },
    ]

    useCanvasStore.setState({ layers })
    render(<LayersPanel />)

    expect(screen.getByText('Rectangle 1')).toBeInTheDocument()
    expect(screen.getByText('Circle 1')).toBeInTheDocument()
  })

  it('toggles layer visibility', async () => {
    const user = userEvent.setup()
    const layer: Layer = {
      id: 'layer-1',
      name: 'Rectangle 1',
      visible: true,
      locked: false,
      objectId: 'obj-1',
      type: 'RECTANGLE',
    }

    useCanvasStore.setState({ layers: [layer] })
    render(<LayersPanel />)

    const visibilityButton = screen.getByLabelText('隠す: Rectangle 1')
    await user.click(visibilityButton)

    const { layers } = useCanvasStore.getState()
    expect(layers[0].visible).toBe(false)
  })

  it('toggles layer lock', async () => {
    const user = userEvent.setup()
    const layer: Layer = {
      id: 'layer-1',
      name: 'Rectangle 1',
      visible: true,
      locked: false,
      objectId: 'obj-1',
      type: 'RECTANGLE',
    }

    useCanvasStore.setState({ layers: [layer] })
    render(<LayersPanel />)

    const lockButton = screen.getByLabelText('ロック: Rectangle 1')
    await user.click(lockButton)

    const { layers } = useCanvasStore.getState()
    expect(layers[0].locked).toBe(true)
  })

  it('renders selected layer', () => {
    const layers: Layer[] = [
      {
        id: 'layer-1',
        name: 'Rectangle 1',
        visible: true,
        locked: false,
        objectId: 'obj-1',
        type: 'RECTANGLE',
      },
      {
        id: 'layer-2',
        name: 'Circle 1',
        visible: true,
        locked: false,
        objectId: 'obj-2',
        type: 'ELLIPSE',
      },
    ]

    useCanvasStore.setState({
      layers,
      selectedObjectId: 'layer-1',
    })

    render(<LayersPanel />)

    // Just verify the layer name is rendered
    expect(screen.getByText('Rectangle 1')).toBeInTheDocument()
  })
})

const createLayer = (name: string, type: Layer['type'], rest: Partial<Layer> = {}): Layer => ({
  id: name,
  name,
  visible: true,
  locked: false,
  objectId: `obj-${name}`,
  type,
  ...rest,
})

const LAYERS: Layer[] = [
  createLayer('円', 'ELLIPSE'),
  createLayer('グループ', 'GROUP'),
  createLayer('四角A', 'RECTANGLE', { parentId: 'グループ' }),
  createLayer('四角B', 'RECTANGLE', { parentId: 'グループ' }),
  createLayer('フォルダ', 'FRAME'),
  createLayer('線', 'LINE', { parentId: 'フォルダ' }),
  createLayer('文字', 'TEXT'),
]

const store = () => useCanvasStore.getState()
const row = (name: string) => screen.getByRole('treeitem', { name })
const names = () => screen.getAllByRole('treeitem').map((e) => e.getAttribute('aria-label'))
const blank = () => screen.getByRole('tree').parentElement!
const nameInput = () => screen.queryByRole('textbox', { name: LAYER_LABELS.name })
const setup = () => {
  render(<LayersPanel />)
  return userEvent.setup()
}

describe('レイヤーの一覧', () => {
  beforeEach(() =>
    useCanvasStore.setState({
      fabricCanvas: null,
      layers: LAYERS,
      selectedLayerIds: [],
      componentEdit: null,
      openGroupIds: [],
    })
  )

  describe('選択', () => {
    it('押した行だけを選び、余白を押すと選択をやめる', async () => {
      const user = setup()
      await user.click(row('円'))
      await user.click(row('文字'))
      expect(store().selectedLayerIds).toEqual(['文字'])
      expect(row('文字')).toHaveAttribute('aria-selected', 'true')
      expect(row('円')).toHaveAttribute('aria-selected', 'false')
      await user.click(blank())
      expect(store().selectedLayerIds).toEqual([])
    })

    it('Ctrl で足し引きし、Shift で続けて選ぶ', async () => {
      const user = setup()
      await user.click(row('文字'))
      await user.keyboard('{Control>}')
      await user.click(row('円'))
      await user.click(row('四角A'))
      expect(store().selectedLayerIds).toEqual(['円', '四角A', '文字'])
      await user.click(row('円'))
      expect(store().selectedLayerIds).toEqual(['四角A', '文字'])
      await user.keyboard('{/Control}')

      await user.click(row('四角B'))
      await user.keyboard('{Shift>}')
      await user.click(row('文字'))
      expect(store().selectedLayerIds).toEqual(['四角B', 'フォルダ', '文字'])
      await user.click(row('円'))
      expect(store().selectedLayerIds).toEqual(['円', 'グループ'])
      await user.keyboard('{/Shift}')
    })

    it('マウスで選んだ後は、続けて押すキーがボードに届くよう、行にフォーカスを残さない', async () => {
      const user = setup()
      await user.click(row('円'))
      expect(document.activeElement).toBe(document.body)
    })
  })

  describe('開閉', () => {
    it('入れ物を閉じると中の行が消え、開くと戻る。選択は変わらない', async () => {
      const user = setup()
      const [closeGroup] = screen.getAllByRole('button', { name: LAYER_LABELS.close })
      await user.click(closeGroup)
      expect(names()).toEqual(['円', 'グループ', 'フォルダ', '線', '文字'])
      expect(row('グループ')).toHaveAttribute('aria-expanded', 'false')
      expect(store().selectedLayerIds).toEqual([])
      await user.click(screen.getByRole('button', { name: LAYER_LABELS.open }))
      expect(names()).toHaveLength(LAYERS.length)
    })

    it('ボードで選んだものが閉じた入れ物の中なら開く。その後に閉じても、開き直さない', async () => {
      const user = setup()
      const closeGroup = () =>
        user.click(screen.getAllByRole('button', { name: LAYER_LABELS.close })[0])
      await closeGroup()
      act(() => store().setSelectedLayerIds(['四角B']))
      expect(row('四角B')).toHaveAttribute('aria-selected', 'true')
      await closeGroup()
      expect(names()).not.toContain('四角B')
      expect(store().selectedLayerIds).toEqual(['四角B'])
    })

    it('取り消しで同じものが選び直されても、閉じた入れ物を開かない', async () => {
      const user = setup()
      act(() => store().setSelectedLayerIds(['四角B']))
      await user.click(screen.getAllByRole('button', { name: LAYER_LABELS.close })[0])
      // 取り消しは、選択をいったん空にしてから元に戻す
      act(() => useCanvasStore.setState({ isUndoRedoAction: true, selectedLayerIds: [] }))
      act(() => store().setSelectedLayerIds(['四角B']))
      act(() => useCanvasStore.setState({ isUndoRedoAction: false }))
      expect(names()).not.toContain('四角B')
      act(() => store().setSelectedLayerIds([]))
      act(() => store().setSelectedLayerIds(['四角B']))
      expect(names()).toContain('四角B')
    })
  })

  describe('名前の変更', () => {
    it('ダブルクリックで入力欄に変わり、Enter で決まる', async () => {
      const user = setup()
      await user.dblClick(screen.getByText('円'))
      await user.keyboard('太陽{Enter}')
      expect(names()[0]).toBe('太陽')
      expect(nameInput()).toBeNull()
    })

    it('Esc でやめたときと、空にしたときは変えない', async () => {
      const user = setup()
      await user.dblClick(screen.getByText('円'))
      await user.keyboard('太陽{Escape}')
      expect(names()[0]).toBe('円')
      await user.dblClick(screen.getByText('円'))
      await user.clear(nameInput()!)
      await user.keyboard('{Enter}')
      expect(names()[0]).toBe('円')
      expect(nameInput()).toBeNull()
    })

    it('前後に空白を足しただけなら、取り消しの記録が増えないよう、何も変えない', async () => {
      const user = setup()
      await user.dblClick(screen.getByText('円'))
      await user.type(nameInput()!, ' ')
      expect(nameInput()).toHaveValue('円 ')
      await user.keyboard('{Enter}')
      expect(nameInput()).toBeNull()
      expect(store().layers).toBe(LAYERS)
    })

    it('日本語の変換を決める Enter では、入力を終えない', async () => {
      const user = setup()
      await user.dblClick(screen.getByText('円'))
      fireEvent.keyDown(nameInput()!, { key: 'Enter', isComposing: true })
      expect(nameInput()).toBeInTheDocument()
    })

    it('F2 で始めると、終えた後は行にフォーカスが戻る', async () => {
      const user = setup()
      await user.tab()
      await user.keyboard('{F2}太陽{Enter}')
      expect(row('太陽')).toHaveFocus()
      await user.keyboard('{F2}月{Escape}')
      expect(row('太陽')).toHaveFocus()
    })

    it('マウスで選んだ後も、F2 で始められる', async () => {
      const user = setup()
      await user.click(row('文字'))
      await user.keyboard('{F2}')
      expect(nameInput()).toHaveValue('文字')
    })
  })

  describe('ドラッグ', () => {
    const ROW_HEIGHT = 28
    const LIST = new DOMRect(0, 100, 240, 400)
    const mouse = createDrag()
    // 行の、上端からの割合
    const at = (name: string, ratio = 0.5) => ({
      x: 80,
      y: LIST.top + (names().indexOf(name) + ratio) * ROW_HEIGHT,
    })
    const drag = (name: string, to: string, ratio?: number) =>
      mouse.drag(row(name), at(name), at(to, ratio))
    // 深さを字下げで表した一覧
    const tree = () =>
      screen
        .getAllByRole('treeitem')
        .map(
          (e) => '-'.repeat(Number(e.ariaLevel ?? e.getAttribute('aria-level')) - 1) + e.ariaLabel
        )
    const ghost = () => document.querySelector('.cursor-grabbing')?.textContent

    beforeEach(() => {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: HTMLElement
      ) {
        const rows = [...document.querySelectorAll<HTMLElement>('[role=treeitem]')]
        const index = rows.indexOf(this)
        return index < 0 ? LIST : new DOMRect(0, LIST.top + index * ROW_HEIGHT, 240, ROW_HEIGHT)
      })
    })
    afterEach(() => vi.restoreAllMocks())

    it('ほかの行に重ねると、2つをまとめた新しいフォルダになり、選ばれる', async () => {
      render(<LayersPanel />)
      await drag('文字', '円')
      expect(tree().slice(0, 4)).toEqual(['フォルダ 1', '-円', '-文字', 'グループ'])
      expect(row('フォルダ 1')).toHaveAttribute('aria-selected', 'true')
    })

    it('行の間に落とすと、その場所へ動く', async () => {
      render(<LayersPanel />)
      await drag('文字', '円', 0.1)
      expect(tree().slice(0, 3)).toEqual(['文字', '円', 'グループ'])
    })

    it('フォルダの行に重ねると中に入り、下の余白へ落とすと外に出る', async () => {
      render(<LayersPanel />)
      await drag('円', 'フォルダ')
      expect(tree()).toEqual(['グループ', '-四角A', '-四角B', 'フォルダ', '-円', '-線', '文字'])
      await mouse.drag(row('線'), at('線'), { x: 80, y: LIST.bottom - 10 })
      expect(tree().slice(-3)).toEqual(['-円', '文字', '線'])
    })

    it('選んでいる行をつかむと、選んだものをまとめて動かす', async () => {
      render(<LayersPanel />)
      act(() => store().setSelectedLayerIds(['円', '文字']))
      await drag('文字', 'フォルダ')
      expect(tree().slice(-4)).toEqual(['フォルダ', '-円', '-文字', '-線'])
      expect(store().selectedLayerIds).toEqual(['円', '文字'])
    })

    it('つかんでいる間は、名前か個数と、離すとどうなるかを見せる', async () => {
      render(<LayersPanel />)
      mouse.press(row('文字'), at('文字'))
      await mouse.move(at('円'))
      expect(ghost()).toBe(`文字${LAYER_LABELS.mergeHint}`)
      await mouse.move(at('フォルダ'))
      expect(ghost()).toBe(`文字「フォルダ」${LAYER_LABELS.enterHint}`)
      mouse.release()
      expect(ghost()).toBeUndefined()

      act(() => store().setSelectedLayerIds(['円', '線']))
      const before = tree()
      mouse.press(row('線'), at('線'))
      await mouse.move(at('グループ', 0.05))
      expect(ghost()).toContain(`2${LAYER_LABELS.items}`)
      fireEvent.keyDown(document.body, { key: 'Escape' })
      expect(ghost()).toBeUndefined()
      mouse.release()
      expect(tree()).toEqual(before)
    })

    it('一覧から離れた所で離すと、何も変えない', async () => {
      render(<LayersPanel />)
      await mouse.drag(row('文字'), at('文字'), { x: 600, y: 120 })
      expect(store().layers).toBe(LAYERS)
    })

    it('閉じたフォルダの上で待つと開く', async () => {
      render(<LayersPanel />)
      act(() => store().setLayersExpanded(['フォルダ'], false))
      expect(names()).not.toContain('線')
      mouse.press(row('円'), at('円'))
      await mouse.move(at('フォルダ'))
      await waitFor(() => expect(names()).toContain('線'))
      mouse.release()
      expect(tree()).toEqual(['グループ', '-四角A', '-四角B', 'フォルダ', '-円', '-線', '文字'])
    })

    it('部品の編集中は、フォルダを作らない', async () => {
      useCanvasStore.setState({
        componentEdit: { componentId: 'c', baselineIds: [] as string[] } as ReturnType<
          typeof store
        >['componentEdit'],
      })
      render(<LayersPanel />)
      await drag('文字', '円', 0.4)
      expect(tree().slice(0, 2)).toEqual(['文字', '円'])
      expect(screen.queryByRole('button', { name: LAYER_MENU_LABELS.createFolder })).toBeNull()
    })

    it('指では、右端のつまみをすぐにつかめる', async () => {
      render(<LayersPanel />)
      const grip = row('文字').querySelector(`[${DRAG_GRIP_ATTRIBUTE}]`)!
      await createDrag('touch').drag(grip, at('文字'), at('円'))
      expect(tree().slice(0, 3)).toEqual(['フォルダ 1', '-円', '-文字'])
    })
  })

  describe('フォルダを作るボタン', () => {
    const button = (name: string) => screen.queryByRole('button', { name })

    it('何も選んでいなければ空のフォルダを作り、選んでいるものがあればまとめる', async () => {
      const user = setup()
      await user.click(button(LAYER_MENU_LABELS.createFolder)!)
      await user.keyboard('下書き{Enter}')
      expect(names()[0]).toBe('下書き')
      // 作った空のフォルダを選んだままなら、もう1つ作る
      expect(button(LAYER_MENU_LABELS.createFolder)).toBeInTheDocument()

      act(() => store().setSelectedLayerIds(['円', '文字']))
      await user.click(button(LAYER_MENU_LABELS.group)!)
      expect(names().slice(0, 4)).toEqual(['下書き', 'フォルダ 1', '円', '文字'])
    })
  })

  describe('メニュー', () => {
    // 項目の文字には、名前の後ろにキーが付く。「ロック」と「ロックを解除」を取り違えないよう、長い名前から比べる
    const menuLabels = Object.values(LAYER_MENU_LABELS).sort((a, b) => b.length - a.length)
    const labels = () =>
      screen
        .getAllByRole('menuitem')
        .map((e) => menuLabels.find((l) => e.textContent?.startsWith(l)))
    const openMenu = (user: ReturnType<typeof userEvent.setup>, target: HTMLElement) =>
      user.pointer({ keys: '[MouseRight]', target })
    const item = (name: string) => screen.getByRole('menuitem', { name: new RegExp(`^${name}`) })

    beforeEach(() => {
      const canvas = new fabric.Canvas(null, { width: 800, height: 600 })
      // jsdom には 2D 描画が無いため、描画だけを無効にする
      canvas.renderAll = () => canvas
      canvas.requestRenderAll = () => canvas
      const shapeOf = (name: string) => {
        const rect = new fabric.Rect({ width: 10, height: 10 })
        rect.data = { id: `obj-${name}` }
        return rect
      }
      const group = new fabric.Group([shapeOf('四角B'), shapeOf('四角A')])
      group.data = { id: 'obj-グループ' }
      canvas.add(shapeOf('文字'), shapeOf('線'), group, shapeOf('円'))
      useCanvasStore.setState({ fabricCanvas: canvas })
    })

    it('選んでいない行の上では、その行だけを選んでから開く', async () => {
      const user = setup()
      await user.click(row('円'))
      await openMenu(user, row('文字'))
      expect(store().selectedLayerIds).toEqual(['文字'])
      expect(labels()).toEqual([
        '名前を変える',
        'フォルダにまとめる',
        '前面へ',
        '背面へ',
        '隠す',
        'ロック',
        '複製',
        '削除',
      ])
      expect(item('前面へ')).toBeEnabled()
      expect(item('背面へ')).toBeDisabled()
    })

    it('複数を選んでいるときは、1つにだけ使える項目を出さない', async () => {
      const user = setup()
      await user.click(row('円'))
      await user.keyboard('{Control>}')
      await user.click(row('文字'))
      await user.keyboard('{/Control}')
      await openMenu(user, row('文字'))
      expect(labels()).toEqual(['フォルダにまとめる', '隠す', 'ロック', '複製', '削除'])
      await user.click(item('フォルダにまとめる'))
      const folder = store().layers.find((l) => l.name === 'フォルダ 1')
      expect(store().selectedLayerIds).toEqual([folder?.id])
      expect(names().slice(0, 3)).toEqual(['フォルダ 1', '円', '文字'])
    })

    it('指では、長押しのメニューの先頭から、選択に足したり外したりできる', async () => {
      const untrack = trackPointer()
      const user = setup()
      const touch = () =>
        fireEvent.pointerDown(document.body, { pointerType: 'touch', isPrimary: true })
      const openByTouch = (name: string) => {
        touch()
        fireEvent.contextMenu(row(name))
      }
      const first = () => screen.getAllByRole('menuitem')[0]

      openByTouch('円')
      expect(first()).toHaveTextContent(LAYER_MENU_LABELS.rename)
      await user.keyboard('{Escape}')
      openByTouch('文字')
      expect(first()).toHaveTextContent(EDITOR_LABELS.addToSelection)
      fireEvent.click(first())
      expect(store().selectedLayerIds).toEqual(['円', '文字'])

      openByTouch('円')
      expect(first()).toHaveTextContent(EDITOR_LABELS.removeFromSelection)
      fireEvent.click(first())
      expect(store().selectedLayerIds).toEqual(['文字'])
      // 直前に触れたのが指かどうかを、次のテストに残さない
      fireEvent.pointerDown(document.body, { pointerType: 'mouse', isPrimary: true })
      untrack()
    })

    it('フォルダでは、ほどく項目が出て、複製は出ない', async () => {
      const user = setup()
      await openMenu(user, row('フォルダ'))
      expect(labels()).toContain('フォルダをほどく')
      expect(labels()).not.toContain('フォルダにまとめる')
      expect(labels()).not.toContain('複製')
      await user.click(item('フォルダをほどく'))
      expect(names().slice(-2)).toEqual(['線', '文字'])
      expect(row('線')).toHaveAttribute('aria-level', '1')
    })

    it('グループには、ボードと同じ「グループを解除」が出て、中身を選んだまま残す', async () => {
      const user = setup()
      await openMenu(user, row('円'))
      expect(screen.queryByRole('menuitem', { name: /^グループを解除/ })).toBeNull()
      await user.keyboard('{Escape}')
      await openMenu(user, row('グループ'))
      await user.click(item('グループを解除'))
      expect(names()).toEqual(expect.arrayContaining(['四角A', '四角B']))
      expect(names()).not.toContain('グループ')
      expect(row('四角A')).toHaveAttribute('aria-level', '1')
    })

    it('フレームには「フレームを外す」が出る', async () => {
      const frame = new fabric.Rect({ width: 100, height: 100 })
      frame.data = { id: 'obj-枠', type: 'frame' }
      store().fabricCanvas?.insertAt(frame, 0, false)
      const inside: Layer = { ...createLayer('円', 'ELLIPSE'), parentId: '枠' }
      useCanvasStore.setState({ layers: [createLayer('枠', 'SECTION'), inside] })
      const user = setup()
      await openMenu(user, row('枠'))
      await user.click(item('フレームを外す'))
      expect(names()).toEqual(['円'])
      expect(store().fabricCanvas?.getActiveObject()?.data?.id).toBe('obj-円')
    })

    it('隠しているもの・ロック中のものには、元に戻す項目を出す', async () => {
      const user = setup()
      act(() => store().setLayersVisible(['文字'], false))
      act(() => store().setLayersLocked(['文字'], true))
      await openMenu(user, row('文字'))
      expect(labels()).toEqual(expect.arrayContaining(['表示する', 'ロックを解除']))
      await user.click(item('表示する'))
      expect(store().layers.find((l) => l.id === '文字')?.visible).toBe(true)
    })

    it('部品の編集中は、一覧に出ている行の中で前後へ動かす', async () => {
      useCanvasStore.setState({
        fabricCanvas: null,
        layers: [
          createLayer('中身A', 'RECTANGLE'),
          createLayer('外側', 'ELLIPSE'),
          createLayer('中身B', 'RECTANGLE'),
        ],
        componentEdit: {
          componentId: 'c',
          baselineIds: ['obj-外側'],
        } as ReturnType<typeof store>['componentEdit'],
      })
      const user = setup()
      await openMenu(user, row('中身A'))
      expect(item('前面へ')).toBeDisabled()
      await user.click(item('背面へ'))
      expect(names()).toEqual(['中身B', '中身A'])
      await openMenu(user, row('中身A'))
      expect(item('背面へ')).toBeDisabled()
    })

    it('余白では、空のフォルダを作り、すぐに名前を付けられる', async () => {
      const user = setup()
      await openMenu(user, blank())
      expect(labels()).toEqual(['空のフォルダを作る'])
      await user.click(item('空のフォルダを作る'))
      await user.keyboard('下書き{Enter}')
      expect(names()[0]).toBe('下書き')
    })
  })

  describe('キー操作', () => {
    it('矢印キーなどで行を移り、中を開閉する。使ったキーはボードに届けない', async () => {
      const onBoardKey = vi.fn()
      window.addEventListener('keydown', onBoardKey)
      const user = setup()
      await user.tab()
      onBoardKey.mockClear()
      expect(row('円')).toHaveFocus()
      await user.keyboard('{ArrowDown}{ArrowRight}{ArrowDown}')
      expect(row('四角B')).toHaveFocus()
      await user.keyboard('{ArrowLeft}')
      expect(row('グループ')).toHaveFocus()
      await user.keyboard('{ArrowLeft}')
      expect(names()).not.toContain('四角A')
      await user.keyboard('{ArrowRight}')
      expect(names()).toContain('四角A')
      await user.keyboard('{End}')
      expect(row('文字')).toHaveFocus()
      await user.keyboard('{Enter}')
      expect(store().selectedLayerIds).toEqual(['文字'])
      await user.keyboard('{Home} ')
      expect(store().selectedLayerIds).toEqual(['円'])
      expect(onBoardKey).not.toHaveBeenCalled()
      await user.keyboard('{Delete}')
      expect(onBoardKey).toHaveBeenCalledTimes(1)
      window.removeEventListener('keydown', onBoardKey)
    })

    it('いた行を消すと、同じあたりの行へ移る', async () => {
      const user = setup()
      await user.tab()
      await user.keyboard('{End}')
      act(() => store().removeLayers(['文字']))
      expect(row('線')).toHaveFocus()
    })

    it('キーで開いたメニューから消しても、同じあたりの行へ移る', async () => {
      const user = setup()
      await user.tab()
      await user.keyboard('{ArrowDown}')
      fireEvent.contextMenu(row('グループ'))
      await user.keyboard('{End}{Enter}')
      expect(names()).toEqual(['円', 'フォルダ', '線', '文字'])
      expect(row('フォルダ')).toHaveFocus()
    })

    it('行がすべて無くなった後に増えても、フォーカスを奪わない', async () => {
      useCanvasStore.setState({ layers: [createLayer('円', 'ELLIPSE')] })
      const user = setup()
      await user.tab()
      expect(row('円')).toHaveFocus()
      act(() => store().removeLayers(['円']))
      act(() => store().setLayers([createLayer('四角', 'RECTANGLE')]))
      expect(names()).toEqual(['四角'])
      expect(document.body).toHaveFocus()
    })

    it('Tab で入れるのは1行だけ。選んでいる行があれば、その行になる', async () => {
      const user = setup()
      const stops = () => screen.getAllByRole('treeitem').filter((e) => e.tabIndex === 0)
      expect(stops()).toEqual([row('円')])
      await user.click(row('四角B'))
      expect(stops()).toEqual([row('四角B')])
    })
  })

  it('部品の編集中は、外側に何も無くても、空のフォルダを並べない', () => {
    useCanvasStore.setState({
      layers: [createLayer('空のフォルダ', 'FRAME'), createLayer('中身', 'RECTANGLE')],
      componentEdit: { componentId: 'c', baselineIds: [] as string[] } as ReturnType<
        typeof store
      >['componentEdit'],
    })
    setup()
    expect(names()).toEqual(['中身'])
  })

  it('部品の編集中は、その部品の中身だけを並べる', () => {
    useCanvasStore.setState({
      componentEdit: {
        componentId: 'c',
        baselineIds: LAYERS.filter((l) => l.name !== '文字').map((l) => l.objectId),
      } as ReturnType<typeof store>['componentEdit'],
    })
    setup()
    expect(names()).toEqual(['文字'])
  })
})
