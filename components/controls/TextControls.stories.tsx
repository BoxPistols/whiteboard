import type { Meta, StoryObj } from '@storybook/nextjs'
import { useArgs } from 'storybook/preview-api'
import { openByClick, withFloatingBar } from '@/.storybook/decorators'
import { STYLE_LABELS } from '@/lib/editor/labels'
import TextControls from './TextControls'

/** 文字の大きさ・太字・位置。文字のある要素の操作バーに出る */
const meta: Meta<typeof TextControls> = {
  title: 'Controls/TextControls',
  component: TextControls,
  parameters: { layout: 'centered' },
  tags: ['autodocs'],
  args: { props: { fontSize: 20, bold: true, textAlign: 'center' } },
  decorators: [withFloatingBar],
  render: function Render(args) {
    const [, update] = useArgs<typeof args>()
    const { props } = args
    return (
      <TextControls
        props={props}
        onChange={(key, value) =>
          update({
            props: { ...props, [key]: value, mixed: props.mixed?.filter((k) => k !== key) },
          })
        }
      />
    )
  },
}

export default meta
type Story = StoryObj<typeof TextControls>

export const Default: Story = {}

/** よく使う大きさは押すだけで選べて、細かい値は数で入れられる */
export const SizeOpened: Story = { play: openByClick(STYLE_LABELS.textSize) }

/** 選んだ文字ごとに大きさや位置が違うとき */
export const Mixed: Story = {
  args: {
    props: {
      fontSize: 20,
      bold: false,
      textAlign: 'left',
      mixed: ['fontSize', 'bold', 'textAlign'],
    },
  },
}
