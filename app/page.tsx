'use client'

import dynamic from 'next/dynamic'

// fabric はブラウザ専用のため、エディタ全体をクライアントだけで読み込む
const Editor = dynamic(() => import('@/components/Editor'), {
  ssr: false,
  loading: () => <div className="h-screen bg-gray-100 dark:bg-gray-900" />,
})

export default function Home() {
  return <Editor />
}
