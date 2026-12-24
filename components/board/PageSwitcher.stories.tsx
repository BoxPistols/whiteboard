import type { Meta, StoryObj } from '@storybook/nextjs'
import { ownFrame, openByClick, withCanvasStore, withFloatingBar } from '@/.storybook/decorators'
import { PAGE_LABELS } from '@/lib/editor/labels'
import type { Page } from '@/lib/store'
import PageSwitcher from './PageSwitcher'

const createPage = (id: string, name: string): Page => ({ id, name, canvasData: null, layers: [] })

const PAGES = [
  createPage('top', 'トップページ'),
  createPage('list', '商品の一覧'),
  createPage('long', '注文の流れ（2月の打ち合わせで決まった分）'),
]

/** いまのページの名前。押すと、ページの切り替え・追加・名前の変更ができる */
const meta: Meta<typeof PageSwitcher> = {
  title: 'Board/PageSwitcher',
  component: PageSwitcher,
  parameters: { layout: 'padded', docs: { story: ownFrame('280px') } },
  tags: ['autodocs'],
  decorators: [withFloatingBar, withCanvasStore({ pages: PAGES, currentPageId: 'top' })],
  play: openByClick(PAGE_LABELS.switcher),
}

export default meta
type Story = StoryObj<typeof PageSwitcher>

/** 行にマウスを重ねると、名前の変更と削除が出る */
export const Default: Story = {}

/** ページが1つだけのときは、削除を出さない */
export const SinglePage: Story = {
  decorators: [withCanvasStore({ pages: PAGES.slice(0, 1) })],
}
