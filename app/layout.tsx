import type { Metadata, Viewport } from 'next'
import { APP_LABELS } from '@/lib/editor/labels'
import { createThemeScript } from '@/lib/slices/pageTheme'
import { DARK_CANVAS_BG, LIGHT_CANVAS_BG } from '@/lib/slices/themeSlice'
import './globals.css'

export const metadata: Metadata = {
  title: APP_LABELS.name,
  description: APP_LABELS.description,
  applicationName: APP_LABELS.name,
  keywords: [...APP_LABELS.keywords],
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: APP_LABELS.name,
  },
  formatDetection: {
    telephone: false,
  },
}

const THEME_SCRIPT = createThemeScript({ light: LIGHT_CANVAS_BG, dark: DARK_CANVAS_BG })

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // 指で広げたときに、ボードではなくページ全体が拡大されて、操作できなくなるのを防ぐ
  maximumScale: 1,
  userScalable: false,
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // 明暗は、React が動く前にスクリプトが付けるため、サーバーが書き出した HTML とは食い違う
    <html lang="ja" suppressHydrationWarning>
      <body>
        {/* head には置かない。Netlify が head に足す改行を、React がこの script と照らし合わせて食い違いとみなし、
            画面を作り直してしまう（#418）。body の先頭なら、画面が描かれる前に動く */}
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
        {children}
      </body>
    </html>
  )
}
