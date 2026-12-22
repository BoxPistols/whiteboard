import { useEffect } from 'react'
import type { Tool, ShortcutConfig } from '@/types'
import { matchesShortcut } from './shortcuts'
import { useCanvasStore } from './store'

interface UseKeyboardShortcutsProps {
  shortcuts: ShortcutConfig[]
  setSelectedTool: (tool: Tool) => void
  deleteSelectedObject?: () => void
  duplicateSelectedObject?: () => void
  copySelectedObject?: () => void
  pasteObject?: () => void
  pasteInPlace?: () => void
  groupObjects?: () => void
  ungroupObjects?: () => void
  resetZoom?: () => void
  resetView?: () => void
  zoomIn?: () => void
  zoomOut?: () => void
  zoomToFit?: () => void
  zoomToSelection?: () => void
  bringToFront?: () => void
  sendToBack?: () => void
  bringForward?: () => void
  sendBackward?: () => void
  showShortcuts?: () => void
  selectAll?: () => void
  deselectAll?: () => void
  moveSelectedObject?: (direction: 'up' | 'down' | 'left' | 'right', useNudge: boolean) => void
  undo?: () => void
  redo?: () => void
  createComponent?: () => void
  toggleScaleMode?: () => void
}

export const useKeyboardShortcuts = ({
  shortcuts,
  setSelectedTool,
  deleteSelectedObject,
  duplicateSelectedObject,
  copySelectedObject,
  pasteObject,
  pasteInPlace,
  groupObjects,
  ungroupObjects,
  resetZoom,
  resetView,
  zoomIn,
  zoomOut,
  zoomToFit,
  zoomToSelection,
  bringToFront,
  sendToBack,
  bringForward,
  sendBackward,
  showShortcuts,
  selectAll,
  deselectAll,
  moveSelectedObject,
  undo,
  redo,
  createComponent,
  toggleScaleMode,
}: UseKeyboardShortcutsProps) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // モーダル表示中はキャンバスのショートカットを無効化（背後で誤動作させない）
      const { showShortcutsModal, showTokenManager } = useCanvasStore.getState()
      if (showShortcutsModal || showTokenManager || e.isComposing) return

      // テキスト入力中は無効化
      const target = e.target as HTMLElement
      if (
        target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable
      ) {
        return
      }

      // ショートカット設定から該当するものを検索
      const matchedShortcut = shortcuts.find((s) => matchesShortcut(e, s))

      if (!matchedShortcut) return

      // アクションに基づいて処理を実行
      const action = matchedShortcut.action

      // ツール切り替え
      if (action.startsWith('setTool:')) {
        const tool = action.replace('setTool:', '') as Tool
        e.preventDefault()
        setSelectedTool(tool)
        return
      }

      // ナッジ（矢印キー移動）
      if (action.startsWith('nudge:')) {
        if (moveSelectedObject) {
          e.preventDefault()
          const parts = action.split(':')
          const direction = parts[1] as 'up' | 'down' | 'left' | 'right'
          const useNudge = parts[2] === 'big'
          moveSelectedObject(direction, useNudge)
        }
        return
      }

      // その他のアクション
      switch (action) {
        case 'undo':
          if (undo) {
            e.preventDefault()
            undo()
          }
          break
        case 'redo':
          if (redo) {
            e.preventDefault()
            redo()
          }
          break
        case 'copy':
          if (copySelectedObject) {
            e.preventDefault()
            copySelectedObject()
          }
          break
        case 'paste':
          // ペースト処理はCanvas.tsxのhandlePasteで統合処理される
          // (画像ペーストと内部クリップボードペーストの両方に対応)
          // ここでe.preventDefault()を呼ばないことで、ブラウザのネイティブpasteイベントを許可
          break
        case 'pasteInPlace':
          if (pasteInPlace) {
            e.preventDefault()
            pasteInPlace()
          }
          break
        case 'duplicate':
          if (duplicateSelectedObject) {
            e.preventDefault()
            duplicateSelectedObject()
          }
          break
        case 'delete':
          if (deleteSelectedObject) {
            e.preventDefault()
            deleteSelectedObject()
          }
          break
        case 'group':
          if (groupObjects) {
            e.preventDefault()
            groupObjects()
          }
          break
        case 'ungroup':
          if (ungroupObjects) {
            e.preventDefault()
            ungroupObjects()
          }
          break
        case 'createComponent':
          if (createComponent) {
            e.preventDefault()
            createComponent()
          }
          break
        case 'toggleScaleMode':
          if (toggleScaleMode) {
            e.preventDefault()
            toggleScaleMode()
          }
          break
        case 'bringToFront':
          if (bringToFront) {
            e.preventDefault()
            bringToFront()
          }
          break
        case 'sendToBack':
          if (sendToBack) {
            e.preventDefault()
            sendToBack()
          }
          break
        case 'bringForward':
          if (bringForward) {
            e.preventDefault()
            bringForward()
          }
          break
        case 'sendBackward':
          if (sendBackward) {
            e.preventDefault()
            sendBackward()
          }
          break
        case 'resetZoom':
          if (resetZoom) {
            e.preventDefault()
            resetZoom()
          }
          break
        case 'resetView':
          if (resetView) {
            e.preventDefault()
            resetView()
          }
          break
        case 'zoomIn':
          if (zoomIn) {
            e.preventDefault()
            zoomIn()
          }
          break
        case 'zoomOut':
          if (zoomOut) {
            e.preventDefault()
            zoomOut()
          }
          break
        case 'zoomToFit':
          if (zoomToFit) {
            e.preventDefault()
            zoomToFit()
          }
          break
        case 'zoomToSelection':
          if (zoomToSelection) {
            e.preventDefault()
            zoomToSelection()
          }
          break
        case 'showShortcuts':
          if (showShortcuts) {
            e.preventDefault()
            showShortcuts()
          }
          break
        case 'selectAll':
          if (selectAll) {
            e.preventDefault()
            selectAll()
          }
          break
        case 'deselect':
          if (deselectAll) {
            e.preventDefault()
            deselectAll()
          }
          break
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [
    shortcuts,
    setSelectedTool,
    deleteSelectedObject,
    duplicateSelectedObject,
    copySelectedObject,
    pasteObject,
    pasteInPlace,
    groupObjects,
    ungroupObjects,
    resetZoom,
    resetView,
    zoomIn,
    zoomOut,
    zoomToFit,
    zoomToSelection,
    bringToFront,
    sendToBack,
    bringForward,
    sendBackward,
    showShortcuts,
    selectAll,
    deselectAll,
    moveSelectedObject,
    undo,
    redo,
    createComponent,
    toggleScaleMode,
  ])
}
