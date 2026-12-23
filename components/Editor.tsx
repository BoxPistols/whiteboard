'use client'

import { useState, useEffect } from 'react'
import Canvas from '@/components/Canvas'
import Toolbar from '@/components/Toolbar'
import LeftPanel from '@/components/LeftPanel'
import MobilePanels from '@/components/MobilePanels'
import PropertiesPanel from '@/components/PropertiesPanel'
import ShortcutsModal from '@/components/ShortcutsModal'
import TokenManagerModal from '@/components/TokenManagerModal'
import { ChevronRightIcon } from '@/components/icons'
import SaveIndicator from '@/components/SaveIndicator'
import { useKeyboardShortcuts } from '@/hooks/useKeyboardShortcuts'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useCanvasStore } from '@/lib/store'

const DESKTOP_QUERY = '(min-width: 768px)'

export default function Editor() {
  const {
    showLeftPanel,
    showRightPanel,
    leftPanelWidth,
    rightPanelWidth,
    toggleLeftPanel,
    toggleRightPanel,
    setLeftPanelWidth,
    setRightPanelWidth,
    loadSavedShortcuts,
    loadSavedNudgeAmount,
    loadSavedTokens,
    loadSavedComponents,
    initializePages,
  } = useCanvasStore()
  const isDesktop = useMediaQuery(DESKTOP_QUERY)
  useKeyboardShortcuts()

  // 保存されたショートカット設定、ナッジ設定、デザイントークンを読み込み＆IndexedDBからページデータ復元
  useEffect(() => {
    loadSavedShortcuts()
    loadSavedNudgeAmount()
    loadSavedTokens()
    // ページ内のインスタンスを最新版に合わせられるよう、コンポーネントを先に読み込む
    void loadSavedComponents()
      .catch((e) => console.error('Failed to load components:', e))
      .then(initializePages)
  }, [
    loadSavedShortcuts,
    loadSavedNudgeAmount,
    loadSavedTokens,
    loadSavedComponents,
    initializePages,
  ])

  const [isResizingLeft, setIsResizingLeft] = useState(false)
  const [isResizingRight, setIsResizingRight] = useState(false)

  // リサイズハンドル処理
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isResizingLeft) {
        const newWidth = Math.max(200, Math.min(e.clientX, 400))
        setLeftPanelWidth(newWidth)
      }
      if (isResizingRight) {
        const newWidth = Math.max(250, Math.min(window.innerWidth - e.clientX, 500))
        setRightPanelWidth(newWidth)
      }
    }

    const handleMouseUp = () => {
      setIsResizingLeft(false)
      setIsResizingRight(false)
    }

    if (isResizingLeft || isResizingRight) {
      document.addEventListener('mousemove', handleMouseMove)
      document.addEventListener('mouseup', handleMouseUp)

      return () => {
        document.removeEventListener('mousemove', handleMouseMove)
        document.removeEventListener('mouseup', handleMouseUp)
      }
    }
  }, [isResizingLeft, isResizingRight, setLeftPanelWidth, setRightPanelWidth])

  return (
    // h-screen + overflow-hidden: ページ全体の高さを画面に固定し、内側リストだけスクロールさせる
    <main className="flex h-dvh flex-col overflow-hidden touch-none">
      <Toolbar />
      <div className="flex flex-1 overflow-hidden relative">
        {/* 左パネルトグルボタン＋パネル */}
        {isDesktop && (
          <div
            className="relative z-40 flex-shrink-0"
            style={{ width: showLeftPanel ? `${leftPanelWidth}px` : '0px' }}
          >
            {/* パネル本体 */}
            {showLeftPanel && <LeftPanel />}

            {/* リサイズハンドル */}
            {showLeftPanel && (
              <div
                className="absolute top-0 right-0 w-1 h-full cursor-col-resize hover:bg-blue-500 transition-colors z-50"
                onMouseDown={() => setIsResizingLeft(true)}
                title="ドラッグしてリサイズ"
              />
            )}

            {/* トグルボタン - パネルの右端に固定 */}
            <button
              onClick={toggleLeftPanel}
              className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-full z-50 w-4 h-10 border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-r flex items-center justify-center text-gray-600 dark:text-gray-300 transition-colors"
              title={showLeftPanel ? '左パネルを隠す' : '左パネルを表示'}
              aria-label={showLeftPanel ? '左パネルを隠す' : '左パネルを表示'}
            >
              <ChevronRightIcon size={12} className={showLeftPanel ? 'rotate-180' : ''} />
            </button>
          </div>
        )}

        <Canvas />

        {/* 右パネルトグルボタン＋パネル */}
        {isDesktop && (
          <div
            className="relative z-40 flex-shrink-0"
            style={{ width: showRightPanel ? `${rightPanelWidth}px` : '0px' }}
          >
            {/* トグルボタン - パネルの左端に固定 */}
            <button
              onClick={toggleRightPanel}
              className="absolute left-0 top-1/2 -translate-y-1/2 -translate-x-full z-50 w-4 h-10 border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-l flex items-center justify-center text-gray-600 dark:text-gray-300 transition-colors"
              title={showRightPanel ? 'プロパティパネルを隠す' : 'プロパティパネルを表示'}
              aria-label={showRightPanel ? 'プロパティパネルを隠す' : 'プロパティパネルを表示'}
            >
              <ChevronRightIcon size={12} className={showRightPanel ? '' : 'rotate-180'} />
            </button>

            {/* リサイズハンドル */}
            {showRightPanel && (
              <div
                className="absolute top-0 left-0 w-1 h-full cursor-col-resize hover:bg-blue-500 transition-colors z-50"
                onMouseDown={() => setIsResizingRight(true)}
                title="ドラッグしてリサイズ"
              />
            )}

            {/* パネル本体 */}
            {showRightPanel && <PropertiesPanel />}
          </div>
        )}
      </div>
      {!isDesktop && <MobilePanels />}

      {/* ショートカット一覧モーダル */}
      <ShortcutsModal />
      {/* デザイントークン管理モーダル */}
      <TokenManagerModal />
      {/* 保存エラー通知 */}
      <SaveIndicator />
    </main>
  )
}
