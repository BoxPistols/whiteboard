'use client'

import CommandButton from '@/components/board/CommandButton'
import ColorButton from '@/components/color/ColorButton'
import HeadsControl from '@/components/controls/HeadsControl'
import MosaicControl from '@/components/controls/MosaicControl'
import StrokeControl from '@/components/controls/StrokeControl'
import TextControls from '@/components/controls/TextControls'
import { TextIcon } from '@/components/icons'
import PopoverButton from '@/components/ui/PopoverButton'
import { PANEL_LABELS, STYLE_LABELS } from '@/lib/editor/labels'
import { eachColor, hasValue, sharedValue } from '@/lib/editor/selectionValues'
import { useCanvasStore, type ObjectProperties } from '@/lib/store'

interface StyleActionsProps {
  props: ObjectProperties
  isWriting?: boolean
  // 文字の操作を1つのボタンにまとめる（幅の狭い画面）
  isCompact?: boolean
}

type ColorKey = 'fill' | 'stroke' | 'textFill'

// 色・線・文字の操作。選んだ要素にあるものだけを並べる
export default function StyleActions({ props, isWriting, isCompact }: StyleActionsProps) {
  const update = useCanvasStore((s) => s.updateObjectProperty)
  const bind = useCanvasStore((s) => s.bindObjectProperty)
  const { kind, count = 1 } = props
  const isLine = kind === 'linear' || kind === 'pen'
  const isSticky = kind === 'sticky'
  // 選んだものに文字が1つも無いときは、書いている間だけ文字の操作を出す。
  // 部品の中の文字は、置いた先では太字（⌘B）しか変えられないため、ここには出さない
  const hasText = props.hasText || (isWriting && hasValue(props, 'fontSize'))
  // ダブルクリックや Enter を知らなくても、図形や線に文字を書けるようにする
  const canWrite = !isWriting && !hasText && count === 1 && (kind === 'shape' || kind === 'linear')

  const renderColor = (key: ColorKey, label: string, face: 'fill' | 'stroke' | 'text') =>
    hasValue(props, key) && (
      <ColorButton
        label={label}
        face={face}
        variant={isSticky && key === 'fill' ? 'sticky' : 'basic'}
        hasTransparent={!isLine && key !== 'textFill'}
        value={sharedValue(props, key)}
        onChange={(color) => update(key, color)}
        sharedAlpha={props.sharedAlphas?.[key]}
        onAdjust={(change) => update(key, eachColor(change))}
        onTokenSelect={isSticky ? undefined : (tokenId) => bind(key, tokenId)}
        boundTokenId={props.tokenRefs?.[key]}
      />
    )

  const textActions = hasText && (
    <>
      {!isSticky && renderColor('textFill', STYLE_LABELS.textFill, 'text')}
      <TextControls props={props} onChange={update} />
    </>
  )

  const hasMosaic = hasValue(props, 'mosaicSize')
  const hasStyle = hasText || hasMosaic || hasValue(props, 'fill') || hasValue(props, 'stroke')
  if (!hasStyle) return null
  return (
    <>
      {hasMosaic && (
        <MosaicControl
          value={sharedValue(props, 'mosaicSize')}
          onChange={(size) => update('mosaicSize', size)}
        />
      )}
      {!isWriting && renderColor('fill', isSticky ? STYLE_LABELS.color : STYLE_LABELS.fill, 'fill')}
      {!isWriting &&
        kind !== 'frame' &&
        renderColor(
          'stroke',
          isLine ? STYLE_LABELS.color : STYLE_LABELS.stroke,
          isLine ? 'fill' : 'stroke'
        )}
      {!isWriting && kind !== 'frame' && hasValue(props, 'strokeWidth') && (
        <StrokeControl
          value={sharedValue(props, 'strokeWidth')}
          onChange={(width) => update('strokeWidth', width)}
          isDashed={sharedValue(props, 'isDashed')}
          onDashedChange={(isDashed) => update('isDashed', isDashed)}
          hasShape={hasValue(props, 'lineShape')}
          shape={sharedValue(props, 'lineShape')}
          onShapeChange={(shape) => update('lineShape', shape)}
        />
      )}
      {!isWriting && hasValue(props, 'heads') && (
        <HeadsControl
          value={sharedValue(props, 'heads')}
          onChange={(heads) => update('heads', heads)}
        />
      )}
      {canWrite && <CommandButton id="openSelection" Icon={TextIcon} label={STYLE_LABELS.write} />}
      {textActions && isCompact ? (
        <PopoverButton
          label={PANEL_LABELS.text}
          side="top"
          gap={12}
          face={<TextIcon size={18} />}
          popoverClassName="flex items-center gap-0.5 !p-1"
        >
          {textActions}
        </PopoverButton>
      ) : (
        textActions
      )}
      {!isWriting && <span className="mx-0.5 h-5 w-px flex-shrink-0 bg-line" />}
    </>
  )
}
