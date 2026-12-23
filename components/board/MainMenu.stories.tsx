import type { Meta, StoryObj } from '@storybook/nextjs'
import { openByClick, withCanvasStore, withFloatingBar } from '@/.storybook/decorators'
import { FILE_LABELS } from '@/lib/editor/labels'
import type { Layer } from '@/types'
import MainMenu from './MainMenu'

const LAYER: Layer = {
  id: 'layer',
  objectId: 'shape',
  name: '長方形 1',
  type: 'RECTANGLE',
  visible: true,
  locked: false,
}

/** 画面の左上のメニュー。書き出し・読み込みと、画面全体の設定をまとめる */
const meta: Meta<typeof MainMenu> = {
  title: 'Board/MainMenu',
  component: MainMenu,
  // ほかの story を操作すると閉じるため、並べて見せる説明のページは作らない
  parameters: { layout: 'padded' },
  play: openByClick(FILE_LABELS.menu),
}

export default meta
type Story = StoryObj<typeof MainMenu>

export const Default: Story = {
  decorators: [withFloatingBar, withCanvasStore({ layers: [LAYER] })],
}

/** 何も置いていない間は、画像としては書き出せない */
export const EmptyBoard: Story = { decorators: [withFloatingBar, withCanvasStore({ layers: [] })] }
