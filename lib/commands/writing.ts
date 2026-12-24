import { canUseClipboard, copyWriting, cutWriting, pasteIntoWriting } from '../text/textClipboard'
import { getActiveEditor } from '../text/writing'
import type { CommandContext, CommandTable } from './commandTypes'

const canCopy = ({ canvas }: CommandContext): boolean =>
  canUseClipboard() && !!getActiveEditor(canvas)?.getSelectedText()

// 書いている文字の上で開いたメニューの操作。どれも、書いている文字を終わらせない
export const writingCommands: CommandTable = {
  'writing:cut': {
    isContinuous: true,
    isEnabled: canCopy,
    run: ({ canvas }) => void cutWriting(canvas),
  },
  'writing:copy': {
    isContinuous: true,
    isEnabled: canCopy,
    run: ({ canvas }) => void copyWriting(canvas),
  },
  'writing:paste': {
    isContinuous: true,
    isEnabled: ({ canvas }) => canUseClipboard() && !!getActiveEditor(canvas),
    run: ({ canvas }) => void pasteIntoWriting(canvas),
  },
  'writing:selectAll': {
    isContinuous: true,
    isEnabled: ({ canvas }) => !!getActiveEditor(canvas)?.text,
    run: ({ canvas }) => {
      getActiveEditor(canvas)?.selectAll()
      canvas.requestRenderAll()
    },
  },
}
