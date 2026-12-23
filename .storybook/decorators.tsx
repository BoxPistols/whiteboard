import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Decorator } from '@storybook/nextjs'
import { userEvent, within } from 'storybook/test'
import { FLOATING_CLASS } from '@/components/ui/styles'
import { useFabricCanvas } from '@/hooks/canvas/useFabricCanvas'
import { useCanvasStore, type CanvasStore } from '@/lib/store'
import { named } from '@/tests/buttonName'

interface CanvasStateProps {
  state: Partial<CanvasStore>
  children: ReactNode
}

// 中の部品より先に、1回だけ入れる（story の中で変えた値を、描き直しで戻さないため）
function CanvasState({ state, children }: CanvasStateProps) {
  useState(() => useCanvasStore.setState(state))
  return <>{children}</>
}

// 画面の状態（store）を用意してから描く
export const withCanvasStore =
  (state: Partial<CanvasStore>): Decorator =>
  (Story) => (
    <CanvasState state={state}>
      <Story />
    </CanvasState>
  )

interface ThemeScopeProps {
  isDark: boolean
  // 地の白い説明のページでは、まわりにもボードの色を見せる
  isInDocs?: boolean
  children: ReactNode
}

// ボードと同じ色の上に描く。暗い画面の印は、いちばん外側の要素に付けて、外れるときに戻す
// （小窓やダイアログは body の直下に出るため、まわりを包むだけでは暗くならない）
function ThemeScope({ isDark, isInDocs, children }: ThemeScopeProps) {
  useEffect(() => {
    if (!isDark) return
    const { classList } = document.documentElement
    classList.add('dark')
    return () => classList.remove('dark')
  }, [isDark])
  return <div className={`bg-board text-ink ${isInDocs ? 'p-4' : ''}`}>{children}</div>
}

// 上のツールバーで選んだ明るさで描く
export const withTheme: Decorator = (Story, { globals, viewMode }) => (
  <ThemeScope isDark={globals.darkMode === 'dark'} isInDocs={viewMode === 'docs'}>
    <Story />
  </ThemeScope>
)

// ボードの上に浮く操作バーの中に置く
export const withFloatingBar: Decorator = (Story) => (
  <div className={`inline-flex items-center rounded-lg p-1 ${FLOATING_CLASS}`}>
    <Story />
  </div>
)

function Board() {
  const ref = useRef<HTMLCanvasElement>(null)
  useFabricCanvas(ref)
  return (
    <div className="absolute inset-0">
      <canvas ref={ref} />
    </div>
  )
}

// 本物のボードを下に敷く（ボードに触る部品のため）
export const withBoard: Decorator = (Story) => (
  <div className="relative h-dvh">
    <Board />
    <Story />
  </div>
)

// 説明のページで、画面の状態（store）が story ごとに違う部品を、別々の枠に分ける。
// 枠は1ページに3つまで（開発中は枠ごとに接続を1本使い、ブラウザの上限の6本に達すると開かなくなる）
export const ownFrame = (height: string) => ({ inline: false, height })

// ボタンを押して、メニューや小窓が開いたところを見せる（story の play に渡す）
export const openByClick =
  (name: string) =>
  async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(within(canvasElement).getByRole('button', { name: named(name) }))
  }
