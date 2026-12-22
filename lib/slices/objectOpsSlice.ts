import type { StateCreator } from 'zustand'
import type { fabric } from 'fabric'
import type { CanvasStore, ObjectProperties } from '../store'
import { isBackgroundDark } from '../storeHelpers'
import { DARK_CANVAS_BG, LIGHT_CANVAS_BG } from './themeSlice'
import { resolveToken, coerceForProp, applyResolvedValue } from '../tokens/tokenResolver'
import { BINDABLE_PROPS, type BindableProp } from '../tokens/tokenConstants'
import { refitGroupInPlace, resizeObjectTo, walkObjects } from '../geometry/resize'
import {
  getDisplayPosition,
  getPaintedColorKeys,
  isAspectLocked,
  readObjectProps,
} from '../editor/objectProps'
import { fitStickyText } from '../editor/sticky'
import { recordInstanceResize } from './componentsSlice'

const isBindableProp = (key: string): key is BindableProp =>
  (BINDABLE_PROPS as readonly string[]).includes(key)

const TEXT_TYPES = new Set(['i-text', 'text', 'textbox'])

// 対象がそのプロパティを持つか。インスタンスは中身側で管理するため直接は紐付けない
const canBind = (obj: fabric.Object, key: BindableProp): boolean => {
  if (obj.data?.type === 'instance') return false
  if (key === 'fontSize') return TEXT_TYPES.has(obj.type ?? '')
  if (key === 'cornerRadius') return obj.type === 'rect'
  if (key === 'fill') return obj.type !== 'line'
  return true
}

// autoInvertText は「既定色（白/黒系）」のテキストだけを反転対象にする
const isDefaultTextColor = (fill: string): boolean => {
  const c = fill.trim().toLowerCase()
  return (
    c === '#000000' ||
    c === '#000' ||
    c === 'black' ||
    c === '#ffffff' ||
    c === '#fff' ||
    c === 'white'
  )
}

// 選択オブジェクトへの操作（プロパティ編集 / ナッジ移動 / 複製 / テキスト自動反転）のスライス。
// store.ts(モノリス)からの段階的分割（fabric 依存）。fabricCanvas/selectedObjectProps/theme 等は
// get() 経由で参照する。
export interface ObjectOpsSlice {
  // 複製モード（Alt+ドラッグ用インジケーター）
  duplicateMode: boolean
  // テキスト色を背景色に応じて自動反転する設定（既定色のみ対象、カスタム色は触らない）
  autoInvertText: boolean
  updateObjectProperty: (key: keyof ObjectProperties, value: number | string) => void
  setLockAspect: (on: boolean) => void
  // グループ内の特定の色を、使われている箇所すべてで差し替える
  replaceGroupColor: (from: string, to: string) => void
  // 選択オブジェクトのプロパティをトークンへバインド/解除（複数選択は対応する要素すべてに適用）
  bindObjectProperty: (key: BindableProp, tokenId: string) => void
  unbindObjectProperty: (key: BindableProp) => void
  moveSelectedObject: (direction: 'up' | 'down' | 'left' | 'right', useNudge: boolean) => void
  setDuplicateMode: (on: boolean) => void
  duplicateSelected: () => void
  setAutoInvertText: (on: boolean) => void
  loadSavedAutoInvertText: () => void
  applyAutoInvertText: () => void
}

export const createObjectOpsSlice: StateCreator<CanvasStore, [], [], ObjectOpsSlice> = (
  set,
  get
) => ({
  duplicateMode: false,
  // デフォルト ON（既定色テキストのみ背景に応じて自動反転）
  autoInvertText: true,
  updateObjectProperty: (key, value) => {
    const { fabricCanvas, selectedObjectProps, theme } = get()
    if (!fabricCanvas) return

    const activeObject = fabricCanvas.getActiveObject()
    if (!activeObject) return

    // fill/stroke 変更時にテーマ追従用の元色(baseFill/baseStroke)と baseTheme を data へ記録する。
    // 3箇所で重複していたロジックを集約（theme はこのクロージャから参照）。
    const applyBaseColorData = (
      obj: fabric.Object,
      patch: { baseFill?: string; baseStroke?: string }
    ) => {
      const currentData = obj.data || { id: crypto.randomUUID() }
      obj.set({ data: { ...currentData, ...patch, baseTheme: theme } })
    }

    // 単一オブジェクトのプロパティを更新するヘルパー関数
    const updateSingleObject = (obj: fabric.Object) => {
      // 生の値で編集したら、そのプロパティのトークン参照は解除する（raw edit wins）
      if (isBindableProp(key) && obj.data?.tokenRefs?.[key]) {
        const { [key]: _removed, ...restRefs } = obj.data.tokenRefs
        obj.data.tokenRefs = restRefs
      }
      // 矢印（Path）の場合、fillとstrokeを連動させる
      if (obj.data?.type === 'arrow' && (key === 'fill' || key === 'stroke')) {
        const colorValue = value as string
        obj.set('fill', colorValue)
        obj.set('stroke', colorValue)
        obj.dirty = true

        applyBaseColorData(obj, { baseFill: colorValue, baseStroke: colorValue })
      } else if (
        obj.type === 'group' &&
        (key === 'fill' || key === 'stroke' || key === 'strokeWidth')
      ) {
        // Groupオブジェクトの場合、子要素のプロパティを更新
        const group = obj as fabric.Group
        const items = group.getObjects()
        items.forEach((item) => {
          if (key === 'fill') item.set('fill', value as string)
          else if (key === 'stroke') item.set('stroke', value as string)
          else if (key === 'strokeWidth') item.set('strokeWidth', value as number)
          if (item.data && key !== 'strokeWidth') {
            const baseKey = key === 'fill' ? 'baseFill' : 'baseStroke'
            item.data = { ...item.data, [baseKey]: value as string, baseTheme: theme }
          }
          if (item.data?.tokenRefs?.[key]) {
            item.data = { ...item.data, tokenRefs: { ...item.data.tokenRefs, [key]: undefined } }
          }
          item.dirty = true
        })
        obj.dirty = true

        // 色が変更された場合、baseColorとbaseThemeを更新
        if (key === 'fill' || key === 'stroke') {
          applyBaseColorData(obj, {
            ...(key === 'fill' && { baseFill: value as string }),
            ...(key === 'stroke' && { baseStroke: value as string }),
          })
        }
      } else if (key === 'width' || key === 'height') {
        // 拡大率ではなく形状を更新し、線幅・文字・矢じりを変形させない
        resizeObjectTo(obj, { [key]: value as number }, isAspectLocked(obj))
        recordInstanceResize(obj)
        if (obj.data?.stickyRole === 'bg') fitStickyText(fabricCanvas, obj)
      } else {
        // 色や他のプロパティを直接設定
        if (key === 'fill') obj.set('fill', value as string)
        else if (key === 'stroke') obj.set('stroke', value as string)
        else if (key === 'strokeWidth') obj.set('strokeWidth', value as number)
        else if (key === 'fontSize') (obj as fabric.IText).set('fontSize', value as number)
        else if (key === 'cornerRadius')
          (obj as fabric.Rect).set({ rx: value as number, ry: value as number })
        else if (key === 'angle') obj.rotate(value as number)
        else if (key === 'opacity') obj.set('opacity', value as number)
        else if (key === 'left' || key === 'top') {
          obj.set(key, (obj[key] ?? 0) + (value as number) - getDisplayPosition(obj)[key])
        }

        // 色が変更された場合、baseColorとbaseThemeを更新
        if (key === 'fill' || key === 'stroke') {
          applyBaseColorData(obj, {
            ...(key === 'fill' && { baseFill: value as string }),
            ...(key === 'stroke' && { baseStroke: value as string }),
          })
        }
      }

      obj.setCoords()
      obj.dirty = true
      // レイヤーパネルから選んだグループ内の要素なら、親グループの寸法と描画も更新する
      if (obj.group?.type === 'group') refitGroupInPlace(obj.group)
    }

    // 複数選択の場合、すべてのオブジェクトを更新
    if (activeObject.type === 'activeSelection') {
      const selection = activeObject as fabric.ActiveSelection
      const objects = selection.getObjects()
      objects.forEach((obj) => {
        updateSingleObject(obj)
      })
    } else {
      // 単一選択の場合
      updateSingleObject(activeObject)
    }

    // 変更を反映
    activeObject.setCoords()
    activeObject.dirty = true
    fabricCanvas.requestRenderAll()

    // 最後に使ったスタイルを記憶（次回の新規作成で引き継ぎ）
    // テキストの fill は shape の fill と別枠で保存する
    if (key === 'fill' && typeof value === 'string') {
      const isText =
        activeObject.type === 'i-text' ||
        activeObject.type === 'text' ||
        activeObject.type === 'textbox'
      get().setStyleDefaults(isText ? { textFill: value } : { fill: value })
    } else if (key === 'stroke' && typeof value === 'string') {
      get().setStyleDefaults({ stroke: value })
    } else if (key === 'strokeWidth' && typeof value === 'number') {
      get().setStyleDefaults({ strokeWidth: value })
    }

    // 自動保存は object:modified 経由（500ms デバウンス）に委譲する。
    // ここで毎回 toJSON すると、スライダードラッグ等の連続呼び出しで巨大 JSON を
    // 大量にアロケートし OOM／クラッシュの原因になっていた
    fabricCanvas.fire('object:modified', { target: activeObject })

    // 縦横比固定などで連動して変わる値も含め、実際の状態から読み直す
    if (selectedObjectProps) {
      set({
        selectedObjectProps:
          activeObject.type === 'activeSelection'
            ? { ...selectedObjectProps, [key]: value }
            : readObjectProps(activeObject),
      })
    }
  },
  replaceGroupColor: (from, to) => {
    const { fabricCanvas, theme } = get()
    const active = fabricCanvas?.getActiveObject()
    if (!fabricCanvas || active?.type !== 'group' || from === to) return
    walkObjects(active, (obj) => {
      if (obj.type === 'group') {
        obj.dirty = true
        return
      }
      getPaintedColorKeys(obj)
        .filter((key) => obj[key] === from)
        .forEach((key) => {
          obj.set({ [key]: to })
          const { [key]: _removed, ...tokenRefs } = obj.data?.tokenRefs ?? {}
          const baseKey = key === 'fill' ? 'baseFill' : 'baseStroke'
          obj.data = { ...obj.data, tokenRefs, [baseKey]: to, baseTheme: theme }
          obj.dirty = true
        })
    })
    fabricCanvas.requestRenderAll()
    fabricCanvas.fire('object:modified', { target: active })
  },
  setLockAspect: (on) => {
    const { fabricCanvas, selectedObjectProps } = get()
    const active = fabricCanvas?.getActiveObject()
    if (!fabricCanvas || !active?.data) return
    active.data = { ...active.data, lockAspect: on }
    fabricCanvas.fire('object:modified', { target: active })
    if (selectedObjectProps)
      set({ selectedObjectProps: { ...selectedObjectProps, lockAspect: on } })
  },
  bindObjectProperty: (key, tokenId) => {
    const { fabricCanvas, tokensData, theme, selectedObjectProps } = get()
    const activeObject = fabricCanvas?.getActiveObject()
    if (!fabricCanvas || !activeObject) return
    const raw = resolveToken(tokensData, tokenId, theme)
    const targets =
      activeObject.type === 'activeSelection'
        ? (activeObject as fabric.ActiveSelection).getObjects()
        : [activeObject]

    targets
      .filter((obj) => canBind(obj, key))
      .forEach((obj) => {
        // 参照を記録し、即時解決して反映する。矢印は軸と矢じりを同色に保つ
        const data = obj.data ?? { id: crypto.randomUUID() }
        const isArrow = data.type === 'arrow' && (key === 'fill' || key === 'stroke')
        const refs = isArrow ? { fill: tokenId, stroke: tokenId } : { [key]: tokenId }
        obj.set({ data: { ...data, tokenRefs: { ...data.tokenRefs, ...refs } } })
        if (raw !== undefined) {
          Object.keys(refs).forEach((prop) =>
            applyResolvedValue(obj, prop as BindableProp, coerceForProp(raw, prop), theme)
          )
        }
        obj.setCoords()
      })
    fabricCanvas.requestRenderAll()
    // バインドは実編集 → 通常の自動保存/履歴に乗せる
    fabricCanvas.fire('object:modified', { target: activeObject })

    if (selectedObjectProps) {
      set({
        selectedObjectProps: {
          ...selectedObjectProps,
          ...(raw !== undefined ? { [key]: coerceForProp(raw, key) } : {}),
          tokenRefs: { ...selectedObjectProps.tokenRefs, [key]: tokenId },
        },
      })
    }
  },
  unbindObjectProperty: (key) => {
    const { fabricCanvas, selectedObjectProps } = get()
    const activeObject = fabricCanvas?.getActiveObject()
    if (!fabricCanvas || !activeObject) return
    const targets =
      activeObject.type === 'activeSelection'
        ? (activeObject as fabric.ActiveSelection).getObjects()
        : [activeObject]

    // 現在値は維持したまま参照だけ外す
    targets.forEach((obj) => {
      if (!obj.data?.tokenRefs?.[key]) return
      const { [key]: _removed, ...restRefs } = obj.data.tokenRefs
      obj.data.tokenRefs = restRefs
    })
    fabricCanvas.fire('object:modified', { target: activeObject })

    if (selectedObjectProps?.tokenRefs?.[key]) {
      const { [key]: _r, ...rest } = selectedObjectProps.tokenRefs
      set({ selectedObjectProps: { ...selectedObjectProps, tokenRefs: rest } })
    }
  },
  moveSelectedObject: (direction, useNudge) => {
    const { fabricCanvas, nudgeAmount, selectedObjectProps } = get()
    if (!fabricCanvas) return

    const activeObject = fabricCanvas.getActiveObject()
    if (!activeObject) return

    // 移動量を決定（通常は1px、Shift押下時はnudgeAmount）
    const moveAmount = useNudge ? nudgeAmount : 1

    let deltaX = 0
    let deltaY = 0

    switch (direction) {
      case 'up':
        deltaY = -moveAmount
        break
      case 'down':
        deltaY = moveAmount
        break
      case 'left':
        deltaX = -moveAmount
        break
      case 'right':
        deltaX = moveAmount
        break
    }

    // 現在の位置を取得
    const currentLeft = activeObject.left || 0
    const currentTop = activeObject.top || 0

    // 新しい位置を設定
    activeObject.set({
      left: currentLeft + deltaX,
      top: currentTop + deltaY,
    })

    activeObject.setCoords()
    if (activeObject.group?.type === 'group') refitGroupInPlace(activeObject.group)
    fabricCanvas.requestRenderAll()
    fabricCanvas.fire('object:modified', { target: activeObject })

    // ストアのプロパティも更新（複数選択は位置を表示しない）
    if (selectedObjectProps?.left !== undefined) {
      set({ selectedObjectProps: { ...selectedObjectProps, ...getDisplayPosition(activeObject) } })
    }
  },
  setDuplicateMode: (on) => set({ duplicateMode: on }),
  setAutoInvertText: (on) => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('twb-auto-invert-text', on ? '1' : '0')
      } catch (e) {
        console.error('Failed to save auto-invert-text:', e)
      }
    }
    set({ autoInvertText: on })
    // トグル直後に既存テキストへ反映（ON 化時に反転、OFF 化時は何もしない）
    if (on) get().applyAutoInvertText()
  },
  loadSavedAutoInvertText: () => {
    if (typeof window === 'undefined') return
    const saved = localStorage.getItem('twb-auto-invert-text')
    if (saved === null) return
    set({ autoInvertText: saved === '1' })
  },
  applyAutoInvertText: () => {
    const { fabricCanvas, autoInvertText, canvasBackground, theme } = get()
    if (!fabricCanvas || !autoInvertText) return
    const bg = canvasBackground || (theme === 'dark' ? DARK_CANVAS_BG : LIGHT_CANVAS_BG)
    const bgIsDark = isBackgroundDark(bg)
    const targetColor = bgIsDark ? '#ffffff' : '#000000'
    let changed = false
    fabricCanvas.getObjects().forEach((obj) => {
      const type = obj.type
      if (type !== 'i-text' && type !== 'text' && type !== 'textbox') return
      const fill = typeof obj.fill === 'string' ? obj.fill.toLowerCase() : ''
      // 既定色（白/黒）のみ対象。ユーザーが任意色を選んだテキストは触らない
      if (!isDefaultTextColor(fill)) return
      if (fill === targetColor) return
      obj.set('fill', targetColor)
      obj.dirty = true
      changed = true
    })
    if (changed) fabricCanvas.requestRenderAll()
  },
  duplicateSelected: () => {
    void get().duplicateSelection()
  },
})
