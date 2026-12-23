'use client'

import { HelpIcon } from '@/components/icons'
import { FLOATING_CLASS } from '@/components/ui/styles'
import { HELP_LABELS } from '@/lib/editor/labels'
import CommandButton from './CommandButton'
import HistoryButtons from './HistoryButtons'
import ZoomControl from './ZoomControl'

const GROUP_CLASS = `pointer-events-auto flex items-center rounded-lg p-1 ${FLOATING_CLASS}`

// 取り消し・倍率・使い方（画面の右下）
export default function ViewControls() {
  return (
    <div className="flex flex-wrap justify-center gap-2">
      <div className={GROUP_CLASS}>
        <HistoryButtons />
      </div>
      <div className={GROUP_CLASS}>
        <ZoomControl />
      </div>
      <div className={GROUP_CLASS}>
        <CommandButton id="showShortcuts" Icon={HelpIcon} label={HELP_LABELS.open} tipAlign="end" />
      </div>
    </div>
  )
}
