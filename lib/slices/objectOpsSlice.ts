import type { StateCreator } from 'zustand'
import type { fabric } from 'fabric'
import type { CanvasStore, ObjectProperties } from '../store'
import { isInstance } from '../components/nodePaths'
import { disconnect } from '../connectors/connectors'
import { readItem, writeItem } from '../dom/safeStorage'
import { applyProperty, styleToRemember, type PropertyValue } from '../editor/applyProperty'
import { adjustDefaultTextColors } from '../editor/autoTextColor'
import {
  getPaintedColorKeys,
  kindOfObject,
  readSelectionProps,
  selectedObjectsOf,
} from '../editor/objectProps'
import { refitSelection } from '../editor/objectGraph'
import { findLayoutFrame, stepInFrame } from '../frames/boardLayout'
import { getFollowers, isFrame } from '../frames/frames'
import { getSceneBox, moveInScene } from '../geometry/absolute'
import type { Point2D } from '../geometry/linear'
import { walkObjects } from '../geometry/resize'
import { refitAncestors } from '../groups/containers'
import { hasLabelStyle, markDirty, resolveLabelFill, setLabel } from '../label/shapeLabel'
import { getActiveTarget } from '../text/editingOwner'
import { dropTokenRefs, refKeysFor } from '../tokens/refKeys'
import type { BindableProp } from '../tokens/tokenConstants'
import { applyResolvedValue, coerceForProp, resolveToken } from '../tokens/tokenResolver'
import { needsRelayout, relayoutInstances } from './componentHelpers'
import { getDefaultBackground } from './themeSlice'

const AUTO_INVERT_KEY = 'twb-auto-invert-text'
const DIRECTIONS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] } as const

// 要素がそのプロパティを持つか
const canBind = (obj: fabric.Object, key: BindableProp): boolean => {
  const kind = kindOfObject(obj)
  if (kind === 'image') return false
  if (kind === 'text') return key === 'textFill' || key === 'fill' || key === 'fontSize'
  if (key === 'textFill' || key === 'fontSize') return hasLabelStyle(obj)
  if (key === 'cornerRadius') return obj.type === 'rect' && kind !== 'sticky'
  // 付箋の色は、専用の色から選ぶ
  if (key === 'fill') return kind !== 'pen' && kind !== 'sticky'
  return kind !== 'sticky'
}

// グループに適用するときは、中の要素それぞれに紐付ける（インスタンスの中身は元の部品で管理する）
const bindTargets = (obj: fabric.Object): fabric.Object[] => {
  if (isInstance(obj)) return []
  return obj.type === 'group' ? (obj as fabric.Group).getObjects().flatMap(bindTargets) : [obj]
}

// 選択オブジェクトへの操作（プロパティ編集 / ナッジ移動 / トークン参照 / テキスト自動反転）のスライス。
export interface ObjectOpsSlice {
  // テキスト色を背景色に応じて自動反転する設定（既定色のみ対象、カスタム色は触らない）
  autoInvertText: boolean
  updateObjectProperty: (key: keyof ObjectProperties, value: PropertyValue) => void
  setLockAspect: (on: boolean) => void
  // グループ内の特定の色を、使われている箇所すべてで差し替える
  replaceGroupColor: (from: string, to: string) => void
  // 選択オブジェクトのプロパティをトークンへバインド/解除（複数選択は対応する要素すべてに適用）
  bindObjectProperty: (key: BindableProp, tokenId: string) => void
  unbindObjectProperty: (key: BindableProp) => void
  moveSelectedObject: (direction: keyof typeof DIRECTIONS, useNudge: boolean) => void
  setAutoInvertText: (on: boolean) => void
  loadSavedAutoInvertText: () => void
  applyAutoInvertText: () => void
}

export const createObjectOpsSlice: StateCreator<CanvasStore, [], [], ObjectOpsSlice> = (
  set,
  get
) => {
  // 変更を画面・保存・履歴・パネルの表示へ反映する
  const commit = (canvas: fabric.Canvas, active: fabric.Object) => {
    refitSelection(canvas)
    active.setCoords()
    markDirty(active)
    canvas.requestRenderAll()
    canvas.fire('object:modified', { target: active })
    // 縦横比の固定などで連動して変わる値も含め、実際の状態から読み直す
    set({ selectedObjectProps: readSelectionProps(active) })
  }

  // 太さが変わると文字の幅も変わるため、部品の中を並べ直す
  const relayoutBold = async (canvas: fabric.Canvas, active: fabric.Object) => {
    const instances: fabric.Object[] = []
    walkObjects(active, (o) => {
      if (isInstance(o) && needsRelayout(canvas, o)) instances.push(o)
    })
    if (instances.length === 0) return
    await relayoutInstances(get, canvas, instances)
    commit(canvas, active)
  }

  // 自動で並べるフレームの中では、並べる向きの矢印で、となりと順を入れ替える
  const stepInLayout = (
    canvas: fabric.Canvas,
    active: fabric.Object,
    frame: fabric.Object,
    { x, y }: Point2D
  ) => {
    const step = frame.data?.layout?.direction === 'row' ? x : y
    if (step === 0) return
    // 続けて押しても、1回ずつ取り消せるようにする
    get().flushHistory()
    const objects = selectedObjectsOf(active)
    if (!stepInFrame(canvas, get().layers, frame, objects, step > 0 ? 1 : -1)) return
    get().settleFrames()
    commit(canvas, active)
  }

  return {
    // デフォルト ON（既定色テキストのみ背景に応じて自動反転）
    autoInvertText: true,
    updateObjectProperty: (key, value) => {
      const { fabricCanvas: canvas, layers, theme, scaleMode: isScale } = get()
      const active = getActiveTarget(canvas)
      if (!canvas || !active) return
      const targets = selectedObjectsOf(active)
      targets.forEach((obj) => {
        const before = getSceneBox(obj)
        applyProperty(obj, key, value, theme, { isScale })
        if (isFrame(obj) && (key === 'left' || key === 'top')) {
          // フレームを動かしたら、中の要素も一緒に動かす
          const after = getSceneBox(obj)
          getFollowers(canvas, layers, [obj]).forEach((o) =>
            moveInScene(o, after.left - before.left, after.top - before.top)
          )
        }
        refitAncestors(obj.group?.type === 'group' ? obj.group : null)
      })
      // 最後に使ったスタイルを記憶（次回の新規作成で引き継ぎ）
      const style = Object.assign({}, ...targets.map((o) => styleToRemember(o, key, value)))
      if (Object.keys(style).length > 0) get().setStyleDefaults(style)
      commit(canvas, active)
      if (key === 'bold') void relayoutBold(canvas, active)
    },
    replaceGroupColor: (from, to) => {
      const { fabricCanvas: canvas, theme } = get()
      const active = getActiveTarget(canvas)
      if (!canvas || active?.type !== 'group' || from === to) return
      walkObjects(active, (obj) => {
        if (obj.type === 'group') return
        if (obj.data?.label?.fill && resolveLabelFill(obj) === from) {
          setLabel(obj, { fill: to, baseFill: to, baseTheme: theme })
        }
        getPaintedColorKeys(obj)
          .filter((key) => obj[key] === from)
          .forEach((key) => {
            obj.set({ [key]: to })
            const { [key]: _removed, ...tokenRefs } = obj.data?.tokenRefs ?? {}
            const baseKey = key === 'fill' ? 'baseFill' : 'baseStroke'
            obj.data = { ...obj.data, tokenRefs, [baseKey]: to, baseTheme: theme }
          })
        markDirty(obj)
      })
      commit(canvas, active)
    },
    setLockAspect: (on) => {
      const canvas = get().fabricCanvas
      const active = getActiveTarget(canvas)
      if (!canvas || !active) return
      selectedObjectsOf(active).forEach((obj) => {
        obj.data = { ...obj.data, lockAspect: on }
      })
      commit(canvas, active)
    },
    bindObjectProperty: (key, tokenId) => {
      const { fabricCanvas: canvas, tokensData, theme } = get()
      const active = getActiveTarget(canvas)
      if (!canvas || !active) return
      const raw = resolveToken(tokensData, tokenId, theme)
      selectedObjectsOf(active)
        .flatMap(bindTargets)
        .filter((obj) => canBind(obj, key))
        .forEach((obj) => {
          // 参照を記録し、即時解決して反映する
          const keys = refKeysFor(obj, key)
          const refs = Object.fromEntries(keys.map((k) => [k, tokenId]))
          obj.data = { ...obj.data, tokenRefs: { ...obj.data?.tokenRefs, ...refs } }
          if (raw === undefined) return
          keys.forEach((k) => applyResolvedValue(obj, k, coerceForProp(raw, k), theme))
          obj.setCoords()
          markDirty(obj)
          refitAncestors(obj.group?.type === 'group' ? obj.group : null)
        })
      commit(canvas, active)
    },
    unbindObjectProperty: (key) => {
      const canvas = get().fabricCanvas
      const active = getActiveTarget(canvas)
      if (!canvas || !active) return
      // 現在値は維持したまま参照だけ外す
      selectedObjectsOf(active)
        .flatMap(bindTargets)
        .forEach((obj) => dropTokenRefs(obj, key))
      commit(canvas, active)
    },
    moveSelectedObject: (direction, useNudge) => {
      const { fabricCanvas: canvas, nudgeAmount, layers } = get()
      const active = getActiveTarget(canvas)
      // ロック中の要素は、矢印キーでも動かさない
      if (!canvas || !active || active.selectable === false) return
      const [x, y] = DIRECTIONS[direction]
      const frame = findLayoutFrame(canvas, layers, selectedObjectsOf(active))
      if (frame) {
        stepInLayout(canvas, active, frame, { x, y })
        return
      }
      const step = useNudge ? nudgeAmount : 1
      disconnect(active)
      const followers = getFollowers(canvas, layers, selectedObjectsOf(active))
      ;[active, ...followers].forEach((obj) => moveInScene(obj, x * step, y * step))
      commit(canvas, active)
    },
    setAutoInvertText: (on) => {
      writeItem(AUTO_INVERT_KEY, on ? '1' : '0')
      set({ autoInvertText: on })
      // トグル直後に既存テキストへ反映（ON 化時に反転、OFF 化時は何もしない）
      if (on) get().applyAutoInvertText()
    },
    loadSavedAutoInvertText: () => {
      const saved = readItem(AUTO_INVERT_KEY)
      if (saved === null) return
      set({ autoInvertText: saved === '1' })
    },
    applyAutoInvertText: () => {
      const { fabricCanvas: canvas, autoInvertText, canvasBackground, theme } = get()
      if (!canvas || !autoInvertText) return
      const background = canvasBackground || getDefaultBackground(theme)
      if (adjustDefaultTextColors(canvas, background)) canvas.requestRenderAll()
    },
  }
}
