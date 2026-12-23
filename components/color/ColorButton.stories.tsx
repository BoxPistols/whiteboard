import type { Meta, StoryObj } from '@storybook/nextjs'
import { useArgs } from 'storybook/preview-api'
import { openByClick, withFloatingBar } from '@/.storybook/decorators'
import { STYLE_LABELS } from '@/lib/editor/labels'
import { TRANSPARENT } from '@/lib/editor/swatches'
import ColorButton from './ColorButton'

const FACES = [
  { face: 'fill', label: STYLE_LABELS.fill },
  { face: 'stroke', label: STYLE_LABELS.stroke },
  { face: 'text', label: STYLE_LABELS.textFill },
] as const
// ふつうの色・要素ごとに違う・透明
const VALUES = ['#2E7DE1', undefined, TRANSPARENT]

/** いまの色を見せるボタン。押すと、色を選ぶ小窓が開く */
const meta: Meta<typeof ColorButton> = {
  title: 'Color/ColorButton',
  component: ColorButton,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  args: { label: STYLE_LABELS.fill, value: '#2E7DE1' },
  decorators: [withFloatingBar],
  render: function Render(args) {
    const [, update] = useArgs<typeof args>()
    return <ColorButton {...args} onChange={(value) => update({ value })} />
  },
}

export default meta
type Story = StoryObj<typeof ColorButton>

/** 押して開いたところ */
export const Opened: Story = { play: openByClick(STYLE_LABELS.fill) }

/** 何の色かを形で示す（塗り・線・文字）。上から、ふつうの色・要素ごとに違うとき・透明 */
export const Faces: Story = {
  render: () => (
    <div className="grid grid-cols-3 gap-1.5">
      {VALUES.map((value) =>
        FACES.map(({ face, label }) => (
          <ColorButton
            key={`${face}-${value}`}
            label={label}
            face={face}
            value={value}
            onChange={() => undefined}
          />
        ))
      )}
    </div>
  ),
}
