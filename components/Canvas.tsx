'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { fabric } from 'fabric'
import {
  useCanvasStore,
  DARK_CANVAS_BG,
  LIGHT_CANVAS_BG,
  CANVAS_SERIALIZE_PROPS,
} from '@/lib/store'
import { useKeyboardShortcuts } from '@/lib/useKeyboardShortcuts'
import { resolveTokensOnCanvas } from '@/lib/tokens/tokenResolver'
import { applyThemeColors } from '@/lib/editor/themeColors'
import {
  applyObjectBehavior,
  applySelectionStyle,
  LINE_HIT_TOLERANCE,
} from '@/lib/editor/objectBehavior'
import { COMPONENT_DRAG_TYPE } from '@/lib/components/componentConstants'
import { isInstance } from '@/lib/components/instance'
import { useSmartResize } from '@/hooks/useSmartResize'
import ContextMenu from '@/components/ContextMenu'
import SelectionToolbar, {
  type SelectionToolbarHandle,
  type SelectionToolbarState,
} from '@/components/SelectionToolbar'
import { useCanvasActions } from '@/hooks/useCanvasActions'
import { useCanvasEvents } from '@/hooks/useCanvasEvents'
import ComponentEditBanner from '@/components/ComponentEditBanner'
import SnapGuideOverlay, { type SnapGuideOverlayHandle } from '@/components/SnapGuideOverlay'
import type { ScreenGuide } from '@/lib/snapping'
import { downscaleImageDataUrl } from '@/lib/canvasUtils'

// ハンドルの見た目は fabric の既定値を差し替えるため、キャンバス生成前に一度だけ行う
applySelectionStyle()

const defaultBackground = (theme: 'light' | 'dark') =>
  theme === 'dark' ? DARK_CANVAS_BG : LIGHT_CANVAS_BG

export default function Canvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fabricCanvasRef = useRef<fabric.Canvas | null>(null)
  const {
    selectedTool,
    setSelectedTool,
    setSelectedObjectId,
    addLayer,
    layers,
    selectedObjectId,
    selectedLayerIds,
    setFabricCanvas,
    setSelectedObjectProps,
    clipboard,
    currentPageId,
    pages,
    pagesInitialized,
    setLoadedPageId,
    updatePageData,
    setLayers,
    groupLayersIntoFolder,
    resetZoom,
    resetView,
    zoomIn,
    zoomOut,
    zoomToFit,
    zoomToSelection,
    theme,
    canvasBackground,
    shortcuts,
    moveSelectedObject,
    undo,
    redo,
    saveHistory,
    clearHistory,
    gridEnabled,
    gridSize,
    gridColor,
    gridOpacity,
    zoom,
    tokensVersion,
    copySelection,
    pasteClipboard,
    duplicateSelection,
    groupSelection,
    ungroupSelection,
    alignSelection,
    restackSelection,
    createComponentFromSelection,
    startComponentEdit,
    detachInstance,
    insertInstance,
    componentEdit,
    scaleMode,
    setScaleMode,
  } = useCanvasStore()

  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null)
  // 選択追従ツールバーは ref 経由で更新（ドラッグ中の高頻度更新で Canvas を再描画させない）
  const selectionToolbarRef = useRef<SelectionToolbarHandle>(null)
  const handleSelectionToolbar = useCallback(
    (s: SelectionToolbarState | null) => selectionToolbarRef.current?.setState(s),
    []
  )
  const [viewportOffset, setViewportOffset] = useState({ x: 0, y: 0 })
  const prevPageIdRef = useRef<string>(currentPageId)
  const hasLoadedRef = useRef(false)
  // canvas が実際に保持しているページID。自動保存はこのページにのみ書き込む
  // （currentPageId はページ切替で即座に変わるが、canvas の中身は非同期ロード完了まで旧ページのまま）
  const loadedPageIdRef = useRef<string | null>(null)
  // ページ読み込み中フラグ。loadFromJSON / clear が発火する object イベントで
  // 過渡的な内容を別ページへ誤保存しないよう自動保存・履歴記録を抑制する
  const isLoadingPageRef = useRef(false)
  const loadIdRef = useRef(0)
  // 画像ペーストをマウス位置に行うため、最後に観測したカーソル位置（キャンバス座標系）を保持
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null)

  // アクションフック
  const { shapeCounterRef, deleteSelectedObject, lockObject, unlockObject } = useCanvasActions(
    fabricCanvasRef.current
  )
  // ハンドル操作を寸法変更に置き換える（保存・履歴の記録より先に登録する）
  useSmartResize(fabricCanvasRef.current)

  // スマートスナップのガイド線オーバーレイ（ref 経由で更新し Canvas を再描画させない）
  const snapGuideRef = useRef<SnapGuideOverlayHandle>(null)
  const handleSnapGuides = useCallback((guides: ScreenGuide[]) => {
    snapGuideRef.current?.setGuides(guides)
  }, [])

  // イベントフック
  useCanvasEvents({
    fabricCanvas: fabricCanvasRef.current,
    shapeCounterRef,
    setSelectedObjectProps,
    onSelectionToolbar: handleSelectionToolbar,
    setViewportOffset,
    onSnapGuides: handleSnapGuides,
  })

  // キーボードショートカット
  // 全選択 / 選択解除（Figma の Cmd+A / Esc 相当）
  const selectAll = useCallback(() => {
    const canvas = fabricCanvasRef.current
    if (!canvas) return
    canvas.discardActiveObject()
    const objects = canvas
      .getObjects()
      .filter((o) => o.selectable && o.evented && o.visible !== false)
    if (objects.length === 0) return
    if (objects.length === 1) {
      canvas.setActiveObject(objects[0])
    } else {
      canvas.setActiveObject(new fabric.ActiveSelection(objects, { canvas }))
    }
    canvas.requestRenderAll()
  }, [])

  const deselectAll = useCallback(() => {
    const canvas = fabricCanvasRef.current
    if (!canvas) return
    if (canvas.getActiveObject()) {
      canvas.discardActiveObject()
      canvas.requestRenderAll()
    }
  }, [])

  useKeyboardShortcuts({
    shortcuts,
    setSelectedTool,
    selectAll,
    deselectAll,
    deleteSelectedObject,
    duplicateSelectedObject: duplicateSelection,
    copySelectedObject: copySelection,
    pasteObject: pasteClipboard,
    pasteInPlace: () => pasteClipboard({ inPlace: true }),
    groupObjects: groupSelection,
    ungroupObjects: ungroupSelection,
    createComponent: createComponentFromSelection,
    toggleScaleMode: () => setScaleMode(!scaleMode),
    resetZoom,
    resetView,
    zoomIn,
    zoomOut,
    zoomToFit,
    zoomToSelection,
    bringToFront: () => restackSelection('front'),
    sendToBack: () => restackSelection('back'),
    bringForward: () => restackSelection('forward'),
    sendBackward: () => restackSelection('backward'),
    showShortcuts: () => useCanvasStore.getState().setShowShortcutsModal(true),
    moveSelectedObject,
    undo,
    redo,
  })

  // クリップボード画像ペースト
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const canvas = fabricCanvasRef.current
      if (!canvas) return

      // テキスト入力中は無効化
      const target = e.target as HTMLElement
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable) {
        return
      }

      const items = e.clipboardData?.items
      if (!items) {
        pasteClipboard({ at: lastPointerRef.current })
        return
      }

      // 画像があるかチェック
      let hasImage = false
      for (let i = 0; i < items.length; i++) {
        const item = items[i]
        if (item.type.indexOf('image') !== -1) {
          hasImage = true
          const blob = item.getAsFile()
          if (!blob) continue

          e.preventDefault()
          const reader = new FileReader()
          reader.onload = async (event) => {
            const rawUrl = event.target?.result as string
            // 巨大画像をそのまま保持すると、保存・履歴のたびに巨大 JSON を生成して
            // OOM クラッシュを起こすため、ペースト時点で最大1600pxにダウンスケール
            const imgUrl = await downscaleImageDataUrl(rawUrl)
            // ダウンスケールと fromURL の間にコンポーネントがアンマウントされる可能性があるため
            // 最新の canvas 参照を毎回チェックする
            if (!fabricCanvasRef.current) return
            fabric.Image.fromURL(imgUrl, (img) => {
              if (!fabricCanvasRef.current) return
              const id = crypto.randomUUID()

              // 最大サイズを制限
              const maxWidth = canvas.width! * 0.5
              const maxHeight = canvas.height! * 0.5
              const scale = Math.min(maxWidth / img.width!, maxHeight / img.height!, 1)
              const drawW = img.width! * scale
              const drawH = img.height! * scale

              // 配置中心: 直近のカーソル位置（キャンバス座標系）。未取得時はビューポート中央へフォールバック
              let centerX: number
              let centerY: number
              if (lastPointerRef.current) {
                centerX = lastPointerRef.current.x
                centerY = lastPointerRef.current.y
              } else {
                const vpt = canvas.viewportTransform || [1, 0, 0, 1, 0, 0]
                const zoom = canvas.getZoom() || 1
                centerX = (canvas.width! / 2 - vpt[4]) / zoom
                centerY = (canvas.height! / 2 - vpt[5]) / zoom
              }

              img.set({
                left: centerX - drawW / 2,
                top: centerY - drawH / 2,
                scaleX: scale,
                scaleY: scale,
                data: { id },
                selectable: true,
                evented: true,
              })

              canvas.add(img)
              canvas.setActiveObject(img)
              canvas.renderAll()

              shapeCounterRef.current.paste += 1
              addLayer({
                id,
                name: `image ${shapeCounterRef.current.paste}`,
                visible: true,
                locked: false,
                objectId: id,
                type: 'VECTOR',
              })
              setSelectedObjectId(id)
              saveHistory()
            })
          }
          reader.readAsDataURL(blob)
          break
        }
      }

      // 画像がなく、内部クリップボードにオブジェクトがある場合
      if (!hasImage) {
        e.preventDefault()
        pasteClipboard({ at: lastPointerRef.current })
      }
    }

    document.addEventListener('paste', handlePaste)
    return () => {
      document.removeEventListener('paste', handlePaste)
    }
  }, [addLayer, setSelectedObjectId, pasteClipboard, saveHistory, shapeCounterRef])

  // Fabric.js 初期化
  useEffect(() => {
    if (!canvasRef.current) return
    const container = canvasRef.current.parentElement
    if (!container) return

    const canvasBg = canvasBackground || defaultBackground(theme)
    const canvas = new fabric.Canvas(canvasRef.current, {
      width: container.clientWidth,
      height: container.clientHeight,
      backgroundColor: canvasBg,
      enableRetinaScaling: true,
      // デフォルト false だと選択中オブジェクトが常に最前面で描画されるため、
      // 付箋の bg を選択したときに text(前面) が隠れる。Figma 等と同様の挙動にするため
      // スタッキング順を維持
      preserveObjectStacking: true,
      // fabric 既定は uniformScaling=true（比率維持が既定で Shift で自由）だが、
      // Figma は逆（自由が既定で Shift 押下中のみ比率維持）。uniScaleKey は既定の
      // 'shiftKey' のままにし、uniformScaling=false で Figma 同様の挙動にする。
      uniformScaling: false,
      targetFindTolerance: LINE_HIT_TOLERANCE,
    })
    // 操作方法（端点ハンドルなど）は保存されないので、読込や複製で追加されるたびに設定する
    canvas.on('object:added', (e) => e.target && applyObjectBehavior(e.target))

    fabricCanvasRef.current = canvas
    setFabricCanvas(canvas)

    // Shift/Cmd押下時に15度スナップ回転
    canvas.on('object:rotating', (e) => {
      const evt = e.e as KeyboardEvent | MouseEvent
      if (evt && (evt.shiftKey || evt.metaKey)) {
        const obj = e.target
        if (obj) {
          obj.set('angle', Math.round((obj.angle || 0) / 15) * 15)
        }
      }
    })

    // ペースト位置決定のため、最後のカーソル位置（キャンバス座標系）を保持。
    // mouse:down でも更新し、右クリック（コンテキストメニュー）位置を反映する。
    const trackPointer = (opt: fabric.IEvent) => {
      const p = canvas.getPointer(opt.e as MouseEvent | TouchEvent)
      lastPointerRef.current = { x: p.x, y: p.y }
    }
    canvas.on('mouse:move', trackPointer)
    canvas.on('mouse:down', trackPointer)

    // ビューポート変更を grid overlay と同期。レイヤークリックによるパン等、
    // 個別ハンドラを経由しない経路でも setViewportTransform 後に grid 位置が
    // 取り残されないよう、after:render で実際の値の変化を検知して反映する
    let lastVpX = 0
    let lastVpY = 0
    const syncViewportOffset = () => {
      const vpt = canvas.viewportTransform
      if (!vpt) return
      if (vpt[4] !== lastVpX || vpt[5] !== lastVpY) {
        lastVpX = vpt[4]
        lastVpY = vpt[5]
        setViewportOffset({ x: lastVpX, y: lastVpY })
      }
    }
    canvas.on('after:render', syncViewportOffset)

    const resizeObserver = new ResizeObserver((entries) => {
      if (entries[0]) {
        canvas.setWidth(entries[0].contentRect.width)
        canvas.setHeight(entries[0].contentRect.height)
        canvas.renderAll()
      }
    })
    resizeObserver.observe(container)

    return () => {
      resizeObserver.disconnect()
      // dispose でも一括解除されるが、リスナー解除の対称性を保つため明示 off
      canvas.off('mouse:move', trackPointer)
      canvas.off('mouse:down', trackPointer)
      canvas.off('after:render', syncViewportOffset)
      canvas.dispose()
      setFabricCanvas(null)
    }
  }, [])

  // canvasBackground / theme 変化時に Canvas の背景色を追従させる
  // （初期化 useEffect の依存は [] なので、ここで別 effect で同期する）
  useEffect(() => {
    const canvas = fabricCanvasRef.current
    if (!canvas) return
    const nextBg = canvasBackground || defaultBackground(theme)
    canvas.setBackgroundColor(nextBg, () => {
      // autoInvertText が ON のとき、既定色テキストを背景に応じて反転
      useCanvasStore.getState().applyAutoInvertText()
      canvas.renderAll()
    })
  }, [canvasBackground, theme])

  // ページデータの読み込み（初回 + ページ切り替え時）
  useEffect(() => {
    const canvas = fabricCanvasRef.current
    if (!canvas) return

    const isPageSwitch = hasLoadedRef.current && prevPageIdRef.current !== currentPageId
    const isInitialLoad = !hasLoadedRef.current

    if (!isInitialLoad && !isPageSwitch) return

    // 初回ロードは IndexedDB のハイドレーション完了（pagesInitialized）まで待つ。
    // 待たないと 100ms タイマーが既定の空 pages に対して先に発火し、空 canvas を
    // ロード→以降ユーザー編集が空内容で保存され、保存済みデータを恒久的に上書きする。
    // ref を立てずに return することで、pagesInitialized が true になった再実行で
    // 初回ロードが正しく走る（deps に pagesInitialized を含めている）。
    if (isInitialLoad && !pagesInitialized) return

    const timer = setTimeout(() => {
      hasLoadedRef.current = true
      prevPageIdRef.current = currentPageId
      isLoadingPageRef.current = true

      // タイマー発火までに pages が再保存されている可能性があるため、最新を取得
      const targetPageId = currentPageId
      const currentPage = useCanvasStore.getState().pages.find((p) => p.id === targetPageId)
      if (!currentPage) {
        isLoadingPageRef.current = false
        return
      }

      setLayers(currentPage.layers || [])

      const loadId = ++loadIdRef.current
      // ロード完了時: 最新の設定（背景・テーマ・コンポーネント・トークン）に合わせてから、
      // canvas が保持するページを記録し、抑制フラグを解除して履歴を取る。
      // store の loadedPageId にも反映し、setCurrentPage の保存ガードが参照できるようにする。
      const finishLoad = async () => {
        const { canvasBackground: bg, theme: t, syncCanvasInstances } = useCanvasStore.getState()
        // clear / loadFromJSON は背景色も消す・巻き戻すため、現在の設定を入れ直す
        canvas.backgroundColor = bg || defaultBackground(t)
        await syncCanvasInstances()
        // 更新を待つ間に別ページの読込が始まっていたら、そちらに任せる
        if (loadIdRef.current !== loadId || fabricCanvasRef.current !== canvas) return
        useCanvasStore.getState().syncLayerOrder()
        loadedPageIdRef.current = targetPageId
        setLoadedPageId(targetPageId)
        isLoadingPageRef.current = false
        useCanvasStore.getState().restoreComponentEdit()
        canvas.requestRenderAll()
        saveHistory()
      }

      if (currentPage.canvasData) {
        // canvasData が壊れている場合 JSON.parse / loadFromJSON が throw し得る。
        // ここで例外が抜けると isLoadingPageRef が true のままになり、自動保存・履歴が
        // 永久に止まるため、必ず finishLoad() で復帰させる
        try {
          canvas.loadFromJSON(JSON.parse(currentPage.canvasData), () => void finishLoad())
        } catch (e) {
          console.error('Failed to load page canvas:', e)
          // canvas を空にする際は store の layers も揃えないと、空 canvas + 旧 layers の
          // 不整合な状態が saveHistory()/自動保存で永続化されてしまう
          setLayers([])
          canvas.clear()
          void finishLoad()
        }
      } else {
        // 空ページの場合はCanvasをクリア
        canvas.clear()
        void finishLoad()
      }
    }, 100)
    return () => clearTimeout(timer)
  }, [pages, currentPageId, pagesInitialized, setLoadedPageId, setLayers, saveHistory])

  // Undo/Redo用の履歴記録（操作完了時にスナップショット保存）
  // 連続イベント（ペースト一括追加、整列、複数選択削除など）で毎回 toJSON するとメモリと CPU を浪費し
  // クラッシュの原因になるため、300ms デバウンスで coalesce する
  useEffect(() => {
    const canvas = fabricCanvasRef.current
    if (!canvas) return

    let snapshotTimer: NodeJS.Timeout | null = null
    const handleHistorySnapshot = () => {
      const state = useCanvasStore.getState()
      if (!state.pagesInitialized || state.isUndoRedoAction || isLoadingPageRef.current) return
      if (snapshotTimer) clearTimeout(snapshotTimer)
      snapshotTimer = setTimeout(() => {
        const s = useCanvasStore.getState()
        if (!s.pagesInitialized || s.isUndoRedoAction || isLoadingPageRef.current) return
        saveHistory()
      }, 300)
    }

    canvas.on('object:modified', handleHistorySnapshot)
    canvas.on('object:added', handleHistorySnapshot)
    canvas.on('object:removed', handleHistorySnapshot)

    return () => {
      if (snapshotTimer) clearTimeout(snapshotTimer)
      canvas.off('object:modified', handleHistorySnapshot)
      canvas.off('object:added', handleHistorySnapshot)
      canvas.off('object:removed', handleHistorySnapshot)
    }
  }, [saveHistory])

  // 自動保存（pagesInitialized になるまで保存を抑制）
  useEffect(() => {
    const canvas = fabricCanvasRef.current
    if (!canvas) return

    let saveTimeout: NodeJS.Timeout
    const handleCanvasChange = () => {
      clearTimeout(saveTimeout)
      saveTimeout = setTimeout(() => {
        const state = useCanvasStore.getState()
        if (!state.pagesInitialized) return
        // ページ読み込み中は保存しない（clear/loadFromJSON の過渡的な内容を書き込まない）
        if (isLoadingPageRef.current) return
        // canvas が保持するページと現在ページが食い違う間（切替の過渡期）は保存しない。
        // これをしないと旧ページの canvas 内容を新ページへ上書きしてデータが壊れる
        const targetPageId = loadedPageIdRef.current
        if (!targetPageId || targetPageId !== state.currentPageId) return
        // 巨大な canvas（多数の画像）では toJSON / stringify が OOM を起こす可能性があるため
        // try/catch で保護し、失敗しても以降の操作が止まらないようにする
        try {
          const json = JSON.stringify(canvas.toJSON(CANVAS_SERIALIZE_PROPS))
          updatePageData(targetPageId, json, state.layers)
        } catch (e) {
          console.error('Auto-save serialization failed:', e)
        }
      }, 500)
    }

    canvas.on('object:modified', handleCanvasChange)
    canvas.on('object:added', handleCanvasChange)
    canvas.on('object:removed', handleCanvasChange)
    canvas.on('text:editing:exited', handleCanvasChange)

    return () => {
      clearTimeout(saveTimeout)
      canvas.off('object:modified', handleCanvasChange)
      canvas.off('object:added', handleCanvasChange)
      canvas.off('object:removed', handleCanvasChange)
      canvas.off('text:editing:exited', handleCanvasChange)
    }
  }, [updatePageData])

  // テーマ切り替え時の色変換
  useEffect(() => {
    const canvas = fabricCanvasRef.current
    if (!canvas) return

    applyThemeColors(canvas, theme)
    canvas.renderAll()
  }, [theme])

  // トークン値の編集（tokensVersion）またはテーマ/モード切替（theme）で、バインド済みの
  // プロパティを再解決してキャッシュ色を補正する。object:modified は発火させない（履歴/自動保存を汚さない）。
  useEffect(() => {
    const canvas = fabricCanvasRef.current
    if (!canvas) return
    // ページ読み込み中は loadFromJSON 側で解決済み。過渡的状態に触らない。
    if (isLoadingPageRef.current) return
    const { tokensData } = useCanvasStore.getState()
    resolveTokensOnCanvas(canvas, tokensData, theme, theme)
    canvas.requestRenderAll()
  }, [tokensVersion, theme])

  // キャンバス右クリック: カーソル下のオブジェクトをヒットテストし、
  // 未選択ならそれを選択してからコンテキストメニューを開く（空白上でも開く＝ペースト用）
  const handleCanvasContextMenu = (e: React.MouseEvent) => {
    e.preventDefault()
    const canvas = fabricCanvasRef.current
    if (!canvas) return

    const target = canvas.findTarget(e.nativeEvent, false) as fabric.Object | undefined
    if (target) {
      const active = canvas.getActiveObject()
      const isPartOfActive =
        active?.type === 'activeSelection' &&
        (active as fabric.ActiveSelection).getObjects().includes(target)
      // 既存の選択（単一/複数）に含まれていなければ、対象を単一選択に切り替える
      if (active !== target && !isPartOfActive) {
        canvas.setActiveObject(target)
        canvas.requestRenderAll()
        if (target.data?.id) {
          setSelectedObjectId(target.data.id)
          const layerId = layers.find((l) => l.objectId === target.data?.id)?.id
          useCanvasStore.getState().setSelectedLayerIds(layerId ? [layerId] : [])
        }
      }
    }
    setContextMenu({ x: e.clientX, y: e.clientY })
  }

  // 右クリックメニューから「フォルダにまとめる」: Canvas の複数選択に同期された
  // selectedLayerIds をそのままフォルダ化する
  const groupSelectionIntoFolder = () => {
    // メニューの有効化条件（2件以上）と揃え、単一レイヤーだけのフォルダ生成を防ぐ
    const ids = useCanvasStore.getState().selectedLayerIds
    if (ids.length >= 2) groupLayersIntoFolder(ids)
  }

  // アセットパネルからのドラッグ&ドロップ配置
  const handleDragOver = (e: React.DragEvent) => {
    if (!e.dataTransfer.types.includes(COMPONENT_DRAG_TYPE)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }
  const handleDrop = (e: React.DragEvent) => {
    const componentId = e.dataTransfer.getData(COMPONENT_DRAG_TYPE)
    const canvas = fabricCanvasRef.current
    if (!componentId || !canvas) return
    e.preventDefault()
    const { x, y } = canvas.getPointer(e.nativeEvent)
    void insertInstance(componentId, { x, y })
  }

  const activeObject = fabricCanvasRef.current?.getActiveObject()

  return (
    <div
      className="flex-1 min-w-0 relative"
      onContextMenu={handleCanvasContextMenu}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      <canvas ref={canvasRef} />
      {/* スマートスナップのガイド線（ドラッグ中のみ表示） */}
      <SnapGuideOverlay ref={snapGuideRef} />
      {gridEnabled && (
        <svg className="absolute inset-0 w-full h-full pointer-events-none" style={{ zIndex: 1 }}>
          <defs>
            <pattern
              id="grid-pattern"
              width={gridSize * (zoom / 100)}
              height={gridSize * (zoom / 100)}
              patternUnits="userSpaceOnUse"
              patternTransform={`translate(${viewportOffset.x % (gridSize * (zoom / 100))}, ${viewportOffset.y % (gridSize * (zoom / 100))})`}
            >
              <path
                d={`M ${gridSize * (zoom / 100)} 0 L 0 0 0 ${gridSize * (zoom / 100)}`}
                fill="none"
                stroke={gridColor}
                strokeWidth="0.5"
                strokeOpacity={gridOpacity / 100}
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#grid-pattern)" />
        </svg>
      )}
      <SelectionToolbar
        ref={selectionToolbarRef}
        onAlignLeft={() => alignSelection('left')}
        onAlignCenter={() => alignSelection('center')}
        onAlignRight={() => alignSelection('right')}
        onAlignTop={() => alignSelection('top')}
        onAlignMiddle={() => alignSelection('middle')}
        onAlignBottom={() => alignSelection('bottom')}
        onDistributeHorizontal={() => alignSelection('distributeH')}
        onDistributeVertical={() => alignSelection('distributeV')}
      />
      <ComponentEditBanner />
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          onClose={() => setContextMenu(null)}
          onCopy={copySelection}
          onPaste={() => pasteClipboard({ at: lastPointerRef.current })}
          onDuplicate={duplicateSelection}
          onDelete={deleteSelectedObject}
          onLock={lockObject}
          onUnlock={unlockObject}
          onBringToFront={() => restackSelection('front')}
          onSendToBack={() => restackSelection('back')}
          onGroup={groupSelection}
          onUngroup={ungroupSelection}
          onCreateComponent={createComponentFromSelection}
          onEditComponent={() => startComponentEdit()}
          onDetachInstance={detachInstance}
          isInstance={isInstance(activeObject)}
          canCreateComponent={!!activeObject && !componentEdit}
          onGroupIntoFolder={groupSelectionIntoFolder}
          canGroupIntoFolder={selectedLayerIds.length >= 2}
          hasSelection={!!selectedObjectId}
          isLocked={
            selectedObjectId ? layers.find((l) => l.objectId === selectedObjectId)?.locked : false
          }
          hasClipboard={!!clipboard}
          canGroup={activeObject?.type === 'activeSelection'}
          canUngroup={activeObject?.type === 'group'}
        />
      )}
    </div>
  )
}
