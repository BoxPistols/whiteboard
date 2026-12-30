'use client'

import { MenuIcon } from '@/components/icons'
import type { MenuItem } from '@/components/ui/Menu'
import MenuButton from '@/components/ui/MenuButton'
import { useFileActions, type FileAction } from '@/hooks/useFileActions'
import { useShortcutText } from '@/hooks/useShortcutText'
import { runCommand } from '@/lib/commands/commands'
import {
  CLOUD_LABELS,
  CLOUD_PROBLEM_LABELS,
  FILE_LABELS,
  HELP_LABELS,
  PANEL_LABELS,
  SAVE_LABELS,
  THEME_LABELS,
} from '@/lib/editor/labels'
import { isWideScreen, togglePanel } from '@/lib/editor/panels'
import { isCloudActive } from '@/lib/slices/cloudSlice'
import { getSaveError } from '@/lib/slices/pagesSlice'
import type { ThemeChoice } from '@/lib/slices/pageTheme'
import { useCanvasStore } from '@/lib/store'
import { TOKEN_LABELS } from '@/lib/tokens/tokenConstants'

const FILE_ACTIONS = new Set<string>([
  'addImage',
  'exportPng',
  'exportJpg',
  'exportSvg',
  'exportJson',
  'importJson',
  'reset',
] satisfies FileAction[])

const THEME_CHOICES = Object.keys(THEME_LABELS) as ThemeChoice[]

const HIDDEN_INPUT = { type: 'file', className: 'hidden', tabIndex: -1 } as const

// 画面の左上のメニュー。書き出し・読み込みと、画面全体の設定をまとめる
export default function MainMenu() {
  const files = useFileActions()
  const textOf = useShortcutText()
  const saveError = useCanvasStore((s) => getSaveError(s.saveErrors))
  const isSynced = useCanvasStore(isCloudActive)
  const cloudPlace = useCanvasStore((s) => s.cloudPlace)
  const cloudProblem = useCanvasStore((s) => s.cloudProblem)
  const savedNote = !isSynced
    ? FILE_LABELS.autoSave
    : cloudProblem
      ? CLOUD_PROBLEM_LABELS[cloudPlace][cloudProblem].title
      : FILE_LABELS.autoSync

  const getGroups = (): MenuItem[][] => {
    const { gridEnabled, themeChoice, layers, componentEdit } = useCanvasStore.getState()
    // 部品の編集中は、ボードの一部だけを開いた状態のため、書き出しも読み込みもできない
    const isEditing = !!componentEdit
    const isEmpty = layers.length === 0
    // 広い画面では、パネルと使い方を開くボタンが外に出ている
    const panels: MenuItem[] = [
      { id: 'left', label: PANEL_LABELS.leftPanel },
      { id: 'right', label: PANEL_LABELS.properties },
    ]
    return [
      [{ id: 'addImage', label: FILE_LABELS.addImage }],
      [
        { id: 'exportPng', label: FILE_LABELS.exportPng, isDisabled: isEditing || isEmpty },
        { id: 'exportJpg', label: FILE_LABELS.exportJpg, isDisabled: isEditing || isEmpty },
        { id: 'exportSvg', label: FILE_LABELS.exportSvg, isDisabled: isEditing || isEmpty },
        { id: 'exportJson', label: FILE_LABELS.exportJson, isDisabled: isEditing },
        { id: 'importJson', label: FILE_LABELS.importJson, isDisabled: isEditing },
      ],
      [{ id: 'cloud', label: CLOUD_LABELS.title }],
      ...(isWideScreen() ? [] : [panels]),
      [
        { id: 'grid', label: PANEL_LABELS.grid, isChecked: gridEnabled },
        { id: 'zoomToFit', label: textOf('zoomToFit').label, shortcut: textOf('zoomToFit').keys },
      ],
      THEME_CHOICES.map((id) => ({
        id,
        label: THEME_LABELS[id],
        isRadio: true,
        isChecked: id === themeChoice,
      })),
      [
        { id: 'tokens', label: TOKEN_LABELS.panelTitle },
        {
          id: 'showShortcuts',
          label: HELP_LABELS.open,
          shortcut: textOf('showShortcuts').keys,
        },
      ],
      [{ id: 'reset', label: FILE_LABELS.reset, isDanger: true, isDisabled: isEditing }],
    ]
  }

  const select = (id: string) => {
    const { toggleGrid, setThemeChoice, setShowTokenManager, setShowCloudDialog } =
      useCanvasStore.getState()
    if (FILE_ACTIONS.has(id)) files.run(id as FileAction)
    else if (id === 'left' || id === 'right') togglePanel(id)
    else if (id === 'grid') toggleGrid()
    else if (id in THEME_LABELS) setThemeChoice(id as ThemeChoice)
    else if (id === 'tokens') setShowTokenManager(true)
    else if (id === 'cloud') setShowCloudDialog(true)
    else runCommand(id)
  }

  return (
    <>
      <MenuButton
        label={FILE_LABELS.menu}
        getGroups={getGroups}
        note={saveError ? SAVE_LABELS[saveError].mark : savedNote}
        onSelect={select}
        tipSide="bottom"
        tipAlign="start"
      >
        <MenuIcon />
      </MenuButton>
      <input
        ref={files.jsonRef}
        accept=".json,application/json"
        aria-label={FILE_LABELS.importJson}
        onChange={files.handleFiles}
        {...HIDDEN_INPUT}
      />
      <input
        ref={files.imageRef}
        accept="image/*"
        multiple
        aria-label={FILE_LABELS.addImage}
        onChange={files.handleFiles}
        {...HIDDEN_INPUT}
      />
    </>
  )
}
