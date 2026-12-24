import type { ComponentType } from 'react'
import type { Meta, StoryObj } from '@storybook/nextjs'
import * as icons from './index'
import type { IconProps } from './index'

// 手で並べると書き漏らすため、書き出しているものをすべて出す
const ICONS = Object.entries(icons) as [string, ComponentType<IconProps>][]
const SIZES = [16, 18, 20, 24, 32]

/** 24×24 のます目に、太さ2の線で描くアイコン。色は、置いた場所の文字の色になる */
const meta: Meta<IconProps> = {
  title: 'Components/Icons',
  parameters: { layout: 'padded' },
  tags: ['autodocs'],
  args: { size: 24 },
}

export default meta
type Story = StoryObj<IconProps>

export const AllIcons: Story = {
  // 説明のページでは先頭に出るため、下の一覧には重ねて出さない
  tags: ['!autodocs'],
  render: ({ size }) => (
    <ul
      className="grid gap-2"
      style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))' }}
    >
      {ICONS.map(([name, Icon]) => (
        <li
          key={name}
          className="flex h-20 flex-col items-center justify-center gap-2 rounded-lg border border-line bg-raised"
        >
          <Icon size={size} />
          <span className="text-xs text-sub">{name}</span>
        </li>
      ))}
    </ul>
  ),
}

/** ボタンの中では 18px か 20px、小さなボタンや名前の横では 16px を使う */
export const Sizes: Story = {
  render: () => (
    <div className="flex items-end gap-4">
      {SIZES.map((size) => (
        <div key={size} className="flex flex-col items-center gap-2">
          <icons.StickyIcon size={size} />
          <span className="text-xs text-sub">{size}</span>
        </div>
      ))}
    </div>
  ),
}
