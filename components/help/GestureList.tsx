'use client'

import { Fragment, type ComponentType } from 'react'
import {
  CopyIcon,
  FolderPlusIcon,
  GroupIcon,
  HandIcon,
  HeadBothIcon,
  ImageIcon,
  LockIcon,
  MarqueeIcon,
  MenuCardIcon,
  ScaleIcon,
  SelectAddIcon,
  SnapOffIcon,
  TextIcon,
  UnlinkIcon,
  ZoomIcon,
  type IconProps,
} from '@/components/icons'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { TOUCH_QUERY } from '@/lib/dom/platform'
import {
  getGestureKey,
  MOUSE_GESTURES,
  TOUCH_GESTURES,
  type Gesture,
  type GestureStep,
} from '@/lib/editor/gestures'
import { HELP_LABELS } from '@/lib/editor/labels'
import Keys from './Keys'

const ICONS: Record<Gesture['id'], ComponentType<IconProps>> = {
  pan: HandIcon,
  zoom: ZoomIcon,
  menu: MenuCardIcon,
  write: TextIcon,
  keep: LockIcon,
  marquee: MarqueeIcon,
  add: SelectAddIcon,
  deep: GroupIcon,
  duplicate: CopyIcon,
  straight: HeadBothIcon,
  ratio: ScaleIcon,
  free: SnapOffIcon,
  unlinked: UnlinkIcon,
  image: ImageIcon,
  folder: FolderPlusIcon,
}

const Way = ({ steps }: { steps: GestureStep[] }) => (
  <span className="flex flex-wrap items-center justify-end gap-1">
    {steps.map((step) =>
      'key' in step ? (
        <Keys key={step.key} names={[getGestureKey(step.key)]} />
      ) : (
        <span key={step.move} className="whitespace-nowrap">
          {step.move}
        </span>
      )
    )}
  </span>
)

// マウス（指で操作する端末では指）でできることの一覧
export default function GestureList() {
  const isTouch = useMediaQuery(TOUCH_QUERY)
  const gestures = isTouch ? TOUCH_GESTURES : MOUSE_GESTURES

  return (
    <section>
      <h3 className="flex h-7 items-center text-sm font-semibold">
        {isTouch ? HELP_LABELS.touch : HELP_LABELS.mouse}
      </h3>
      {/* 段の数は文字の大きさから決める。画面の幅で決めると、文字を大きくしたとき名前が切れる */}
      <ul className="columns-[18.5rem] gap-x-6 text-sm">
        {gestures.map(({ id, label, ways }) => {
          const Icon = ICONS[id]
          return (
            <li
              key={id}
              className="flex min-h-7 break-inside-avoid flex-wrap items-center gap-x-2 touch:min-h-11"
            >
              <span className="flex min-w-0 flex-auto items-center gap-2">
                <Icon size={18} className="flex-shrink-0 text-sub" />
                <span className="min-w-0">{label}</span>
              </span>
              <span className="ml-auto flex flex-wrap items-center justify-end gap-1.5 text-xs text-sub">
                {ways.map((steps, i) => (
                  <Fragment key={i}>
                    {i > 0 && <span>/</span>}
                    <Way steps={steps} />
                  </Fragment>
                ))}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
