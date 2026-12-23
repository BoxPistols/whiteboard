import type { Meta, StoryObj } from '@storybook/nextjs'
import { BASIC_SWATCHES, SWATCH_COLUMNS, TRANSPARENT } from '@/lib/editor/swatches'
import Swatch from './Swatch'

const [TRANSPARENT_SWATCH] = BASIC_SWATCHES
const BLUE = BASIC_SWATCHES.find((s) => s.name === '青') ?? TRANSPARENT_SWATCH

/** 色の見本。押すと、その色になる */
const meta: Meta<typeof Swatch> = {
  title: 'Color/Swatch',
  component: Swatch,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  args: { name: BLUE.name, color: BLUE.value, isSelected: false, onSelect: () => undefined },
}

export default meta
type Story = StoryObj<typeof Swatch>

export const Default: Story = {}

export const Selected: Story = { args: { isSelected: true } }

/** 何も塗らないことは、斜線で示す */
export const Transparent: Story = {
  args: { name: TRANSPARENT_SWATCH.name, color: TRANSPARENT },
}

/** 基本の色。1行に7色ずつ、無彩色・淡い色・基本の色・濃い色の順に並ぶ */
export const Palette: Story = {
  render: () => (
    <div className="grid gap-1" style={{ gridTemplateColumns: `repeat(${SWATCH_COLUMNS}, auto)` }}>
      {BASIC_SWATCHES.map(({ name, value }) => (
        <Swatch
          key={value}
          name={name}
          color={value}
          isSelected={value === BLUE.value}
          onSelect={() => undefined}
        />
      ))}
    </div>
  ),
}
