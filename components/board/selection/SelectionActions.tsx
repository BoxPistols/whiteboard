'use client'

import type { ReactNode } from 'react'
import AlignmentPanel from '@/components/AlignmentPanel'
import CommandButton from '@/components/board/CommandButton'
import {
  AlignLeftIcon,
  CheckIcon,
  ComponentIcon,
  CopyIcon,
  EditIcon,
  GroupIcon,
  MoreIcon,
  ResetIcon,
  TrashIcon,
  UngroupIcon,
  UnlinkIcon,
} from '@/components/icons'
import LayoutControl from '@/components/controls/LayoutControl'
import VariantControl from '@/components/controls/VariantControl'
import IconButton from '@/components/ui/IconButton'
import MenuButton from '@/components/ui/MenuButton'
import PopoverButton from '@/components/ui/PopoverButton'
import ScrollRow from '@/components/ui/ScrollRow'
import { getBoardMenu } from '@/lib/commands/boardMenu'
import { canRunCommand, runCommand } from '@/lib/commands/commands'
import { COMPONENT_LABELS } from '@/lib/components/componentConstants'
import { PANEL_LABELS, STYLE_LABELS } from '@/lib/editor/labels'
import { togglePanel } from '@/lib/editor/panels'
import { useCanvasStore, type ObjectProperties } from '@/lib/store'
import { stopTextEditing } from '@/lib/text/writing'
import StyleActions from './StyleActions'

const MIN_DISTRIBUTE = 3
const PANEL_ID = 'properties'

const finishWriting = () => {
  const { fabricCanvas: canvas } = useCanvasStore.getState()
  if (canvas) stopTextEditing(canvas)
}

// 並んだ操作のまとまり。中身があるときだけ、後ろに区切りを入れる
const Section = ({ children }: { children: ReactNode }) => (
  <>
    {children}
    <span className="mx-0.5 h-5 w-px flex-shrink-0 bg-line" />
  </>
)

interface SelectionActionsProps {
  props: ObjectProperties
  // 文字を書いている途中
  isWriting: boolean
  // 狭い画面の下に固定するバー。右クリックやキーの代わりに、複製・削除も並べる
  isDocked: boolean
}

interface StructureActionsProps {
  props: ObjectProperties
}

// 置いた部品の操作。同じ部品なら、いくつ選んでいても同じものを出す
function InstanceActions({ props: { componentId, variantId, mixed } }: StructureActionsProps) {
  const canEdit = useCanvasStore(() => canRunCommand('editComponent'))
  const canReset = useCanvasStore(() => canRunCommand('resetInstance'))
  if (!componentId) return null
  return (
    <Section>
      <VariantControl
        componentId={componentId}
        variantId={variantId}
        isMixed={mixed?.includes('variantId')}
      />
      {canEdit && (
        <CommandButton id="editComponent" Icon={EditIcon} label={COMPONENT_LABELS.editLong} />
      )}
      {canReset && (
        <CommandButton id="resetInstance" Icon={ResetIcon} label={COMPONENT_LABELS.reset} />
      )}
      <CommandButton id="detachInstance" Icon={UnlinkIcon} label={COMPONENT_LABELS.detachLong} />
    </Section>
  )
}

// 種類ごとの、まとめ方に関する操作
function StructureActions({ props }: StructureActionsProps) {
  const { kind, count = 1, componentId, layout } = props
  const isEditing = useCanvasStore((s) => !!s.componentEdit)
  if (count > 1) {
    return (
      <>
        <InstanceActions props={props} />
        <Section>
          <PopoverButton
            label={STYLE_LABELS.arrange}
            side="top"
            gap={12}
            face={<AlignLeftIcon size={18} />}
          >
            <AlignmentPanel
              canDistribute={count >= MIN_DISTRIBUTE}
              onAlign={(mode) => runCommand(`align:${mode}`)}
            />
          </PopoverButton>
          <CommandButton id="group" Icon={GroupIcon} />
          {/* 同じ部品だけを選んでいるときは、「部品にする」を「編集」と取り違えないよう「その他」に任せる */}
          {!isEditing && !componentId && (
            <CommandButton id="createComponent" Icon={ComponentIcon} />
          )}
        </Section>
      </>
    )
  }
  if (kind === 'instance') return <InstanceActions props={props} />
  if (kind === 'group') {
    return (
      <Section>
        <CommandButton id="ungroup" Icon={UngroupIcon} />
        {!isEditing && <CommandButton id="createComponent" Icon={ComponentIcon} />}
      </Section>
    )
  }
  if (kind === 'frame') {
    return (
      <Section>
        <LayoutControl layout={layout ?? null} />
        {!isEditing && <CommandButton id="createComponent" Icon={ComponentIcon} />}
      </Section>
    )
  }
  return null
}

// 選んだ要素の種類に合わせて、よく使う操作だけを並べる。残りは「その他」と右のパネルにある
export default function SelectionActions({ props, isWriting, isDocked }: SelectionActionsProps) {
  if (isWriting) {
    return (
      <>
        <StyleActions props={props} isWriting />
        {/* 指で操作する端末には Esc が無いため、書き終えるボタンを出す */}
        <IconButton
          label={PANEL_LABELS.done}
          onClick={finishWriting}
          className="hidden text-accent-ink touch:inline-flex"
        >
          <CheckIcon />
        </IconButton>
      </>
    )
  }

  const actions = (
    <>
      <StyleActions props={props} isCompact={isDocked} />
      <StructureActions props={props} />
    </>
  )
  // 狭い画面では右のパネルを開くボタンが無いため、ここから開けるようにする
  const panelItems = isDocked ? [[{ id: PANEL_ID, label: PANEL_LABELS.properties }]] : []
  return (
    <>
      {isDocked ? <ScrollRow>{actions}</ScrollRow> : actions}
      {isDocked && (
        <>
          <CommandButton id="duplicate" Icon={CopyIcon} />
          <CommandButton id="delete" Icon={TrashIcon} />
        </>
      )}
      <MenuButton
        label={STYLE_LABELS.more}
        getGroups={() => [...panelItems, ...getBoardMenu(false)]}
        onSelect={(id) => (id === PANEL_ID ? togglePanel('right') : runCommand(id))}
      >
        <MoreIcon size={18} />
      </MenuButton>
    </>
  )
}
