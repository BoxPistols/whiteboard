import { createRoot } from 'react-dom/client'
import type { Preview } from '@storybook/nextjs'
import Tooltip from '@/components/ui/Tooltip'
import { useCanvasStore } from '@/lib/store'
import { withTheme } from './decorators'
import '../app/globals.css'

const VIEWPORTS = {
  phone: { name: 'スマホ', styles: { width: '390px', height: '844px' } },
  tablet: { name: 'タブレット', styles: { width: '768px', height: '1024px' } },
  desktop: { name: 'パソコン', styles: { width: '1440px', height: '900px' } },
}

const preview: Preview = {
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
    // 背景は、製品と同じ名前付きの色で塗る（withTheme）
    backgrounds: { disable: true },
    viewport: { options: VIEWPORTS },
  },
  globalTypes: {
    darkMode: {
      description: '画面の明るさ',
      toolbar: {
        title: '画面の明るさ',
        icon: 'moon',
        items: [
          { value: 'light', title: 'ライトモード', icon: 'sun' },
          { value: 'dark', title: 'ダークモード', icon: 'moon' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: { darkMode: 'light' },
  decorators: [withTheme],
  // ボタンの説明は、製品と同じように画面に1つだけ置く（1ページに story がいくつ並んでも、重ねて出さない）
  beforeAll: () => {
    const root = createRoot(document.body.appendChild(document.createElement('div')))
    root.render(<Tooltip />)
    return () => root.unmount()
  },
  // トークンの色なども、選んだ明るさに合わせる
  beforeEach: ({ globals }) => {
    useCanvasStore.setState({ theme: globals.darkMode === 'dark' ? 'dark' : 'light' })
    // story の中で変えた状態を、次に開く story へ持ち越さない
    return () => useCanvasStore.setState(useCanvasStore.getInitialState(), true)
  },
}

export default preview
