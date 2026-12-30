import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import RootLayout from '@/app/layout'

const html = renderToStaticMarkup(
  <RootLayout>
    <p>board</p>
  </RootLayout>
)

describe('RootLayout', () => {
  // Netlify が head に足す改行と食い違い、React が画面を作り直すため（#418）
  it('head に自分の要素を置かない', () => {
    expect(html).not.toContain('<head')
  })

  it('明暗を決めるスクリプトを、画面より先に動かす', () => {
    expect(html).toMatch(/<body><script>.*prefers-color-scheme.*<\/script><p>board<\/p><\/body>/s)
  })
})
