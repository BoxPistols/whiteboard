'use client'

import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useCanvasStore } from '@/lib/store'
import {
  BINDABLE_PROP_LABELS,
  PROP_ALLOWED_TYPES,
  TOKEN_LABELS,
  TOKEN_NAME_PREFIX,
  type BindableProp,
} from '@/lib/tokens/tokenConstants'
import { coerceForProp, resolveToken } from '@/lib/tokens/tokenResolver'
import type { DesignToken } from '@/lib/tokens/tokenTypes'
import { CheckIcon } from './icons'

const COLOR_PROPS: BindableProp[] = ['fill', 'stroke']
const SIZE_PROPS: BindableProp[] = ['cornerRadius', 'strokeWidth', 'fontSize']
const HEX6 = /^#[0-9a-fA-F]{6}$/

interface TargetSwitchProps {
  props: BindableProp[]
  value: BindableProp
  onChange: (prop: BindableProp) => void
}

// トークンをどのプロパティに適用するかの切替
function TargetSwitch({ props, value, onChange }: TargetSwitchProps) {
  return (
    <div
      role="group"
      aria-label={TOKEN_LABELS.applyTo}
      className="flex rounded bg-gray-100 p-0.5 dark:bg-gray-800"
    >
      {props.map((prop) => (
        <button
          key={prop}
          type="button"
          aria-pressed={value === prop}
          onClick={() => onChange(prop)}
          className={`rounded px-2 py-0.5 text-xs ${
            value === prop
              ? 'bg-white text-gray-900 shadow-sm dark:bg-gray-600 dark:text-gray-100'
              : 'text-gray-600 dark:text-gray-400'
          }`}
        >
          {BINDABLE_PROP_LABELS[prop]}
        </button>
      ))}
    </div>
  )
}

interface TokenRowProps {
  token: DesignToken
  prop: BindableProp
}

function TokenRow({ token, prop }: TokenRowProps) {
  const { tokensData, theme, selected, bind, unbind, updateToken } = useCanvasStore(
    useShallow((s) => ({
      tokensData: s.tokensData,
      theme: s.theme,
      selected: s.selectedObjectProps,
      bind: s.bindObjectProperty,
      unbind: s.unbindObjectProperty,
      updateToken: s.updateToken,
    }))
  )
  const value = resolveToken(tokensData, token.id, theme)
  const isApplied = selected?.tokenRefs?.[prop] === token.id
  const canApply = !!selected && !selected.componentId
  const color = HEX6.test(String(value)) ? String(value) : '#000000'

  return (
    <li className="flex items-center gap-2">
      {token.type === 'color' && (
        <input
          type="color"
          value={color}
          onChange={(e) =>
            updateToken(token.id, { values: { ...token.values, [theme]: e.target.value } })
          }
          title={`${token.name}${TOKEN_LABELS.editValue}`}
          aria-label={`${token.name}${TOKEN_LABELS.editValue}`}
          className="h-6 w-6 flex-shrink-0 cursor-pointer rounded border border-gray-300 bg-transparent p-0 dark:border-gray-600"
        />
      )}
      <button
        type="button"
        disabled={!canApply}
        aria-pressed={isApplied}
        onClick={() => (isApplied ? unbind(prop) : bind(prop, token.id))}
        className={`flex min-w-0 flex-1 items-center gap-2 rounded px-2 py-1 text-left text-xs enabled:hover:bg-gray-100 disabled:cursor-default dark:enabled:hover:bg-gray-800 ${
          isApplied
            ? 'bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300'
            : 'text-gray-900 dark:text-gray-100'
        }`}
      >
        <span className="min-w-0 flex-1 truncate">{token.name}</span>
        {isApplied && <CheckIcon size={14} className="flex-shrink-0" />}
        {token.type !== 'color' && (
          <span className="flex-shrink-0 tabular-nums text-gray-600 dark:text-gray-400">
            {value !== undefined && coerceForProp(value, prop)}
          </span>
        )}
      </button>
    </li>
  )
}

interface TokenGroupProps {
  title: string
  props: BindableProp[]
  tokens: DesignToken[]
}

// 名前が別の用途（radius/ など）を示すトークンは、その用途を選んだときだけ出す
const isForProp = (token: DesignToken, prop: BindableProp, props: BindableProp[]): boolean => {
  if (!PROP_ALLOWED_TYPES[prop].includes(token.type)) return false
  const prefix = token.name.split('/')[0]
  const isKnown = props.some((p) => TOKEN_NAME_PREFIX[p] === prefix)
  return !isKnown || TOKEN_NAME_PREFIX[prop] === prefix
}

function TokenGroup({ title, props, tokens }: TokenGroupProps) {
  const [prop, setProp] = useState<BindableProp>(props[0])
  if (tokens.length === 0) return null
  return (
    <section>
      <div className="mb-1 flex items-center justify-between gap-2">
        <h3 className="text-xs font-medium text-gray-700 dark:text-gray-300">{title}</h3>
        <TargetSwitch props={props} value={prop} onChange={setProp} />
      </div>
      <ul className="space-y-0.5">
        {tokens
          .filter((t) => isForProp(t, prop, props))
          .map((t) => (
            <TokenRow key={t.id} token={t} prop={prop} />
          ))}
      </ul>
    </section>
  )
}

// トークンを選択中の要素へ直接適用するパネル。細かな編集は管理画面で行う
export default function TokensPanel() {
  const tokens = useCanvasStore((s) => s.tokensData.tokens)
  const hasSelection = useCanvasStore((s) => !!s.selectedObjectProps)
  const addStarterTokens = useCanvasStore((s) => s.addStarterTokens)
  const setShowTokenManager = useCanvasStore((s) => s.setShowTokenManager)

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-3">
      {tokens.length === 0 ? (
        <>
          <p className="text-xs leading-relaxed text-gray-600 dark:text-gray-400">
            {TOKEN_LABELS.empty}
          </p>
          <button
            type="button"
            onClick={addStarterTokens}
            className="rounded bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700"
          >
            {TOKEN_LABELS.addStarter}
          </button>
        </>
      ) : (
        <>
          {!hasSelection && (
            <p className="text-xs text-gray-600 dark:text-gray-400">{TOKEN_LABELS.applyHint}</p>
          )}
          <TokenGroup
            title={TOKEN_LABELS.colors}
            props={COLOR_PROPS}
            tokens={tokens.filter((t) => t.type === 'color')}
          />
          <TokenGroup
            title={TOKEN_LABELS.sizes}
            props={SIZE_PROPS}
            tokens={tokens.filter((t) => t.type !== 'color')}
          />
        </>
      )}
      <button
        type="button"
        onClick={() => setShowTokenManager(true)}
        className="rounded border border-gray-300 px-3 py-1.5 text-sm text-gray-900 hover:bg-gray-100 dark:border-gray-600 dark:text-gray-100 dark:hover:bg-gray-800"
      >
        {TOKEN_LABELS.manage}
      </button>
    </div>
  )
}
