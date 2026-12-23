'use client'

import { useState } from 'react'
import { COMPONENT_LABELS } from '@/lib/components/componentConstants'
import { useCanvasStore } from '@/lib/store'
import { ComponentIcon } from './icons'
import ComponentCard from './library/ComponentCard'
import CreateComponentButton from './library/CreateComponentButton'
import { matchesName } from './library/matchesName'
import SearchField from './library/SearchField'

// 一覧を見渡すより、名前で探すほうが早くなる件数
const SEARCH_THRESHOLD = 7

// 左パネルの「部品」。選んだ要素を部品にし、一覧から何度でも置く
export default function AssetsPanel() {
  const components = useCanvasStore((s) => s.components)
  const [query, setQuery] = useState('')
  // 作ったばかりの部品がボタンのすぐ下に出るよう、新しい順に並べる
  const visible = components.filter((c) => matchesName(c.name, query)).reverse()
  // 絞り込んだまま部品を消して件数が減っても、絞り込みを外せるようにする
  const hasSearch = components.length >= SEARCH_THRESHOLD || !!query

  return (
    <div className="flex h-full flex-col">
      <div className="flex-shrink-0 space-y-2 p-3">
        {/* 絞り込んだままだと、作った部品が一覧に出ないことがある */}
        <CreateComponentButton onCreate={() => setQuery('')} />
        {hasSearch && <SearchField value={query} onChange={setQuery} />}
      </div>
      {components.length === 0 ? (
        <div className="flex min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4 text-center text-sm [word-break:auto-phrase]">
          <div className="m-auto flex flex-col items-center gap-2">
            <ComponentIcon size={28} className="text-sub" />
            <p>{COMPONENT_LABELS.empty}</p>
            <p className="text-sub">{COMPONENT_LABELS.emptyHint}</p>
          </div>
        </div>
      ) : visible.length === 0 ? (
        <p className="px-3 py-6 text-center text-sm text-sub">{COMPONENT_LABELS.noMatch}</p>
      ) : (
        <ul className="grid min-h-0 flex-1 touch-pan-y auto-rows-min grid-cols-[repeat(auto-fill,minmax(min(calc(50%-6px),112px),1fr))] gap-x-3 gap-y-2 overflow-y-auto px-3 pb-3 pt-1">
          {visible.map((c) => (
            <ComponentCard key={c.id} component={c} />
          ))}
        </ul>
      )}
    </div>
  )
}
