'use client'

import { useEffect, useRef, useState } from 'react'
import { EyedropperIcon } from '@/components/icons'
import IconButton from '@/components/ui/IconButton'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { hexToRgba, parseColor } from '@/lib/colorUtils'
import { keepBoardFocus } from '@/lib/dom/focus'
import { TOUCH_QUERY } from '@/lib/dom/platform'
import { getBoardTone } from '@/lib/editor/boardTone'
import { COLOR_LABELS, PANEL_LABELS } from '@/lib/editor/labels'
import { loadSavedColors, rememberColor } from '@/lib/editor/savedColors'
import { BASIC_SWATCHES, TRANSPARENT, type Swatch as SwatchItem } from '@/lib/editor/swatches'
import { STICKY_COLORS } from '@/lib/editor/sticky'
import { useCanvasStore } from '@/lib/store'
import { resolveToken } from '@/lib/tokens/tokenResolver'
import { readTokenPlaces } from '@/lib/tokens/tokenPlaces'
import type { DesignToken } from '@/lib/tokens/tokenTypes'
import { withoutRemoved } from '@/lib/tokens/visibleTokens'
import HexInput from './HexInput'
import { MIXED_STYLE } from './mixedStyle'
import OpacityInput, { isEmptyColor, type MixedColorProps } from './OpacityInput'
import Swatch from './Swatch'
import SwatchSection, { SWATCH_GRID_CLASS } from './SwatchSection'

interface EyeDropperApi {
  open: () => Promise<{ sRGBHex: string }>
}

export interface ColorPickerProps extends MixedColorProps {
  // 選んだ要素ごとに違うときは undefined
  value: string | undefined
  onChange: (color: string) => void
  // 付箋では、付箋の色だけを大きく見せる
  variant?: 'basic' | 'sticky'
  hasTransparent?: boolean
  // 指定すると、登録した色（トークン）も選べる
  onTokenSelect?: (tokenId: string) => void
  boundTokenId?: string
}

// 数が多いときは、下の入力欄が遠くならないよう、中で送る（続きがあると分かるよう、行の途中で切る）
const LONG_LIST_CLASS = 'max-h-[9.5rem] overflow-y-auto'
const STICKY_SWATCHES: readonly SwatchItem[] = STICKY_COLORS

const withAlpha = (hex: string, alpha: number): string =>
  alpha === 1 ? hex : hexToRgba(hex, alpha)

const createEyeDropper = (): EyeDropperApi | null => {
  const { EyeDropper } = window as unknown as { EyeDropper?: new () => EyeDropperApi }
  return EyeDropper ? new EyeDropper() : null
}

// 色を選ぶ小窓の中身。見本・最近使った色・トークン・細かい指定を1枚に収める
export default function ColorPicker({
  value,
  onChange,
  variant = 'basic',
  hasTransparent = true,
  onTokenSelect,
  boundTokenId,
  sharedAlpha,
  onAdjust,
}: ColorPickerProps) {
  const [{ recent, registered }] = useState(loadSavedColors)
  const tokensData = useCanvasStore((s) => s.tokensData)
  const tone = useCanvasStore(getBoardTone)
  const isTouch = useMediaQuery(TOUCH_QUERY)
  const { hex, alpha } = parseColor(value ?? '')
  const isEmpty = isEmptyColor(value)
  // 色を選んでも、透け具合は変えない（塗っていないときは、透けない色にする）
  const kept = (value === undefined ? sharedAlpha : alpha) || 1

  // 閉じるときに使っていた色を、次からすぐ選べるように覚える（ドラッグ中の途中の色は残さない）
  const picked = useRef<string | null>(null)
  useEffect(
    () => () => {
      if (picked.current) rememberColor(picked.current)
    },
    []
  )

  const pick = (color: string) => {
    picked.current = color
    onChange(color)
  }
  const pickHex = (next: string) => pick(withAlpha(next, kept))
  const isCurrent = (color: string): boolean =>
    value !== undefined &&
    (color === TRANSPARENT ? isEmpty : !isEmpty && hex === parseColor(color).hex)

  const renderSwatch = ({ name, value: color }: SwatchItem) => (
    <Swatch
      key={color}
      name={name}
      color={color}
      isSelected={isCurrent(color)}
      onSelect={() => (color === TRANSPARENT ? pick(color) : pickHex(color))}
    />
  )
  // 透け具合も含めて、そのまま使う
  const renderSaved = (color: string) => (
    <Swatch
      key={color}
      name={color}
      color={color}
      isSelected={value?.toLowerCase() === color.toLowerCase()}
      onSelect={() => pick(color)}
    />
  )
  const colorTokens = onTokenSelect
    ? withoutRemoved(tokensData).tokens.filter((t) => t.type === 'color')
    : []
  const places = readTokenPlaces(tokensData)
  const nameOf = ({ id, name }: DesignToken): string =>
    places.has(id) ? `${name}（${places.get(id)}）` : name
  const isSticky = variant === 'sticky'
  const swatches = isSticky
    ? STICKY_SWATCHES
    : BASIC_SWATCHES.filter((s) => hasTransparent || s.value !== TRANSPARENT)

  const pickFromScreen = () =>
    void createEyeDropper()
      ?.open()
      .then(({ sRGBHex }) => pickHex(sRGBHex.toUpperCase()))
      // 選ばずにやめたときは、何もしない
      .catch(() => undefined)

  return (
    <div className="w-[15rem] max-w-full space-y-3 touch:w-[18.75rem]">
      <div className={SWATCH_GRID_CLASS}>
        {/* 「透明」を出さないときも場所を空けて、縦に並ぶ色をそろえる */}
        {!isSticky && !hasTransparent && <span />}
        {swatches.map(renderSwatch)}
      </div>
      {recent.length > 0 && (
        <SwatchSection title={COLOR_LABELS.recent}>{recent.map(renderSaved)}</SwatchSection>
      )}
      {registered.length > 0 && (
        <SwatchSection title={COLOR_LABELS.registered} className={LONG_LIST_CLASS}>
          {registered.map(renderSaved)}
        </SwatchSection>
      )}
      {colorTokens.length > 0 && (
        <SwatchSection title={COLOR_LABELS.tokens}>
          {colorTokens.map((token) => (
            <Swatch
              key={token.id}
              name={nameOf(token)}
              color={String(resolveToken(tokensData, token.id, tone) ?? '')}
              isSelected={token.id === boundTokenId}
              onSelect={() => onTokenSelect?.(token.id)}
            />
          ))}
        </SwatchSection>
      )}
      <div className="flex items-center gap-1.5">
        <span
          // 値がそろっていないときに、欄が示す黒を、選んだ色と見間違えないようにする
          style={value === undefined ? MIXED_STYLE : undefined}
          className="flex h-8 w-8 flex-shrink-0 overflow-hidden rounded bg-raised ring-1 ring-inset ring-line focus-within:ring-2 focus-within:ring-focus touch:h-11 touch:w-11"
        >
          <input
            type="color"
            title={COLOR_LABELS.custom}
            aria-label={COLOR_LABELS.custom}
            value={hex}
            // iPhone や iPad は、フォーカスが移ったときに色の画面を開くため、止めない
            onMouseDown={isTouch ? undefined : keepBoardFocus}
            onChange={(e) => pickHex(e.target.value.toUpperCase())}
            className={`h-full w-full cursor-pointer bg-transparent p-0.5 ${value === undefined ? 'opacity-0' : ''}`}
          />
        </span>
        <HexInput value={value === undefined ? undefined : isEmpty ? '' : hex} onChange={pickHex} />
        {!isSticky && (
          <OpacityInput
            label={PANEL_LABELS.opacity}
            value={value}
            onChange={pick}
            sharedAlpha={sharedAlpha}
            onAdjust={onAdjust}
            className="w-[4.25rem] flex-shrink-0"
          />
        )}
        {'EyeDropper' in window && (
          <IconButton label={COLOR_LABELS.eyedropper} tipAlign="end" onClick={pickFromScreen}>
            <EyedropperIcon size={18} />
          </IconButton>
        )}
      </div>
    </div>
  )
}
