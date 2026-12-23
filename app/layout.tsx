import type { Metadata, Viewport } from 'next'
import { APP_LABELS } from '@/lib/editor/labels'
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

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  )
}
