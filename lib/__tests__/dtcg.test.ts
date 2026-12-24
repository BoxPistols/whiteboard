import { describe, it, expect } from 'vitest'
import { exportToDTCG, importFromDTCG } from '../tokens/dtcg'
import { recognizeMode } from '../tokens/modeNames'
import { createEmptyTokensData } from '../tokens/tokenConstants'
import type { DesignToken, TokensData } from '../tokens/tokenTypes'

const sample: TokensData = {
  version: 1,
  modes: [
    { id: 'light', name: 'Light' },
    { id: 'dark', name: 'Dark' },
  ],
  collections: [{ id: 'c1', name: 'Brand', modeIds: ['light', 'dark'] }],
  tokens: [
    {
      id: 't1',
      name: 'brand/primary',
      collectionId: 'c1',
      type: 'color',
      values: { light: '#ffffff', dark: '#000000' },
    },
    {
      id: 't2',
      name: 'space/sm',
      collectionId: 'c1',
      type: 'dimension',
      values: { light: 4, dark: 8 },
    },
  ],
}

// トークンID は import で再採番されるため、比較対象から除外して正規化する
function normalize(d: TokensData) {
  const collName = (id: string) => d.collections.find((c) => c.id === id)?.name
  return {
    modes: d.modes,
    collections: d.collections.map((c) => ({ name: c.name, modeIds: c.modeIds })),
    tokens: d.tokens
      .map((t) => ({
        name: t.name,
        type: t.type,
        collection: collName(t.collectionId),
        values: t.values,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  }
}

describe('DTCG export/import', () => {
  it('ロスレス roundtrip（ID を除く）', () => {
    const dtcg = exportToDTCG(sample)
    const back = importFromDTCG(dtcg)
    expect(normalize(back)).toEqual(normalize(sample))
  })

  it('export は DTCG 形状（$type/$value/$extensions, コレクショングループ）になる', () => {
    const dtcg = exportToDTCG(sample) as Record<string, Record<string, Record<string, unknown>>>
    // メタ
    expect((dtcg.$extensions as Record<string, unknown>)['com.whiteboard.tokens']).toBeDefined()
    // コレクション名のグループ → パスネスト → リーフ
    const leaf = dtcg.Brand.brand.primary as {
      $type: string
      $value: string
      $extensions: Record<string, unknown>
    }
    expect(leaf.$type).toBe('color')
    expect(leaf.$value).toBe('#ffffff') // 先頭モード(light)
    expect((leaf.$extensions['com.whiteboard.modeValues'] as Record<string, unknown>).dark).toBe(
      '#000000'
    )
  })

  it('モード欠損トークンは欠損モードを補完する（light のみ → dark へ複製）', () => {
    // $extensions を持たない最小 DTCG（$value のみ）
    const minimal = {
      Imported: {
        only: { $type: 'color', $value: '#abcdef' },
      },
    }
    const data = importFromDTCG(minimal)
    const tok = data.tokens.find((t) => t.name === 'only')!
    expect(tok.type).toBe('color')
    // 既定モード（light/dark）両方に値が入る
    expect(tok.values.light).toBe('#abcdef')
    expect(tok.values.dark).toBe('#abcdef')
    // コレクションは "Imported" として作られる
    expect(data.collections.some((c) => c.name === 'Imported')).toBe(true)
  })

  it('部分モード($extensions に light のみ)も全モードへ補完', () => {
    const dtcg = {
      Brand: {
        partial: {
          $type: 'color',
          $value: '#111111',
          $extensions: { 'com.whiteboard.modeValues': { light: '#111111' } },
        },
      },
      $extensions: {
        'com.whiteboard.tokens': {
          version: 1,
          modes: [
            { id: 'light', name: 'Light' },
            { id: 'dark', name: 'Dark' },
          ],
          collections: [{ id: 'c1', name: 'Brand', modeIds: ['light', 'dark'] }],
        },
      },
    }
    const data = importFromDTCG(dtcg)
    const tok = data.tokens.find((t) => t.name === 'partial')!
    expect(tok.values.light).toBe('#111111')
    expect(tok.values.dark).toBe('#111111') // 補完
  })
})

describe('ほかのツールが書き出した DTCG の読み込み', () => {
  // { グループ: { 名前: 値 } } の形で読み込み、名前ごとの値（ライト）を返す
  const read = (dtcg: object) => {
    const { tokens, skippedCount } = importFromDTCG(dtcg)
    return {
      values: Object.fromEntries(tokens.map((t) => [t.name, t.values.light])),
      types: Object.fromEntries(tokens.map((t) => [t.name, t.type])),
      skippedCount,
    }
  }

  // 値の形だけでは、大きさと数値を見分けられないものがある
  it('種類を親のグループから引き継ぐ', () => {
    const { types, values } = read({
      $type: 'dimension',
      Brand: {
        color: { $type: 'color', base: { primary: { $value: '#112233' } } },
        space: { sm: { $value: 4 }, ratio: { $type: 'number', $value: 1.5 } },
      },
    })
    expect(types).toEqual({
      'color/base/primary': 'color',
      'space/sm': 'dimension',
      'space/ratio': 'number',
    })
    expect(values['space/ratio']).toBe(1.5)
  })

  it('別のトークンを指す値をたどり、種類も引き継ぐ', () => {
    const { values, types } = read({
      color: {
        blue: { $type: 'color', $value: '#0000ff' },
        primary: { $value: '{color.blue}' },
        button: { $value: '{color.primary}' },
      },
    })
    expect(values).toEqual({ blue: '#0000ff', primary: '#0000ff', button: '#0000ff' })
    expect(types.button).toBe('color')
  })

  it('いちばん外側のまとまりを省いた参照は、自分のまとまりから先に探す', () => {
    const { tokens } = importFromDTCG({
      light: { bg: { $type: 'color', $value: '#ffffff' }, card: { $value: '{bg}' } },
      dark: { bg: { $type: 'color', $value: '#000000' }, card: { $value: '{bg}' } },
    })
    expect(tokens.filter((t) => t.name === 'card').map((t) => t.values)).toEqual([
      { light: '#ffffff', dark: '#000000' },
    ])
  })

  it('終わらない参照と、見つからない参照は読み飛ばして数える', () => {
    const { values, skippedCount } = read({
      color: {
        $type: 'color',
        ok: { $value: '#112233' },
        a: { $value: '{color.b}' },
        b: { $value: '{color.a}' },
        self: { $value: '{color.self}' },
        gone: { $value: '{color.none}' },
      },
    })
    expect(values).toEqual({ ok: '#112233' })
    expect(skippedCount).toBe(4)
  })

  it.each([
    [8, 8],
    ['8', 8],
    ['8px', 8],
    ['-0.5px', -0.5],
    ['0.5rem', 8],
    ['1.25em', 20],
    [{ value: 8, unit: 'px' }, 8],
    [{ value: 0.75, unit: 'rem' }, 12],
  ])('大きさ %j を数値の %d にする', ($value, expected) => {
    expect(read({ g: { x: { $type: 'dimension', $value } } }).values.x).toBe(expected)
  })

  it.each([
    ['#2563eb', '#2563eb'],
    ['#abc', '#aabbcc'],
    ['#2563ebff', '#2563eb'],
    ['#00000080', 'rgba(0, 0, 0, 0.5)'],
    ['rgb(255, 128, 0)', '#FF8000'],
    ['rgba(255,128,0,0.25)', 'rgba(255, 128, 0, 0.25)'],
    ['rgb(255 128 0 / 25%)', 'rgba(255, 128, 0, 0.25)'],
    ['transparent', 'transparent'],
    [{ colorSpace: 'srgb', components: [1, 0.5, 0] }, '#FF8000'],
    [{ colorSpace: 'srgb', components: [1, 0.5, 0], alpha: 0.5 }, 'rgba(255, 128, 0, 0.5)'],
    [{ colorSpace: 'display-p3', components: [1, 0.5, 0], hex: '#ff8000' }, '#ff8000'],
    [
      { colorSpace: 'srgb', components: [1, 0.5, 0], alpha: 0.4, hex: '#ff8000' },
      'rgba(255, 128, 0, 0.4)',
    ],
  ])('色 %j を %s にする', ($value, expected) => {
    expect(read({ g: { x: { $type: 'color', $value } } }).values.x).toBe(expected)
  })

  it('使えない種類と読み取れない値を省いて、数を返す', () => {
    const { values, skippedCount } = read({
      g: {
        shadow: { $type: 'shadow', $value: { offsetX: '0px', color: '#000000' } },
        type: { $type: 'typography', $value: { fontFamily: 'Inter', fontSize: '16px' } },
        family: { $type: 'fontFamily', $value: ['Inter', 'sans-serif'] },
        oklch: { $type: 'color', $value: 'oklch(0.7 0.1 200)' },
        wide: { $type: 'dimension', $value: '50vw' },
        // 種類がどこにも無いものは、値の形で見分ける
        guessed: { $value: '#112233' },
        text: { $value: 'hello' },
      },
    })
    expect(values).toEqual({ guessed: '#112233' })
    expect(skippedCount).toBe(6)
  })

  it('Tokens Studio の種類の名前も読む', () => {
    const { types } = read({
      global: {
        card: { $type: 'borderRadius', $value: '8px' },
        thin: { $type: 'borderWidth', $value: '1' },
        body: { $type: 'fontSizes', $value: '16' },
      },
    })
    expect(types).toEqual({ card: 'dimension', thin: 'dimension', body: 'dimension' })
  })

  it('グループ自身の値（$root）は、グループの名前で読む', () => {
    const { values } = read({
      Brand: {
        $type: 'color',
        accent: { $root: { $value: '#111111' }, light: { $value: '{Brand.accent.$root}' } },
      },
    })
    expect(values).toEqual({ accent: '#111111', 'accent/light': '#111111' })
  })

  it.each([[null], [12], ['text'], [[]], [{}], [{ a: 1, b: { c: 'x' } }]])(
    'トークンの無いデータ %j では0個になる',
    (json) => {
      const { importedCount, tokens } = importFromDTCG(json)
      expect(importedCount).toBe(0)
      expect(tokens).toEqual([])
    }
  )
})

describe('いまのトークンへの統合', () => {
  const tokenOf = (data: TokensData, name: string): DesignToken =>
    data.tokens.find((t) => t.name === name)!
  const withoutCounts = (dtcg: unknown, current: TokensData): TokensData => {
    const {
      importedCount: _imported,
      skippedCount: _skipped,
      unclearCount: _unclear,
      ...data
    } = importFromDTCG(dtcg, current)
    return data
  }
  // ファイルに書き出して読み直すのと同じ状態にする
  const toFile = (data: TokensData) => JSON.parse(JSON.stringify(exportToDTCG(data)))

  it('書き出して読み込んでも、ID を含めて何も変わらない', () => {
    const current: TokensData = {
      ...sample,
      collections: [...sample.collections, { id: 'c2', name: '空', modeIds: ['light', 'dark'] }],
      tokens: [
        ...sample.tokens,
        {
          id: 't3',
          name: 'glass',
          collectionId: 'c1',
          type: 'color',
          values: { light: 'rgba(10, 20, 30, 0.35)', dark: 'transparent' },
        },
        // 名前が入れ子になっているもの（どちらの順でも）
        {
          id: 't4',
          name: 'glass/deep',
          collectionId: 'c1',
          type: 'number',
          values: { light: 1, dark: 2 },
        },
        {
          id: 't5',
          name: 'a/b/c',
          collectionId: 'c1',
          type: 'number',
          values: { light: 3, dark: 3 },
        },
        {
          id: 't6',
          name: 'a/b',
          collectionId: 'c1',
          type: 'number',
          values: { light: 4, dark: 4 },
        },
        // オブジェクトの決まった名前と同じもの
        {
          id: 't7',
          name: '__proto__/constructor',
          collectionId: 'c1',
          type: 'number',
          values: { light: 5, dark: 5 },
        },
      ],
    }
    expect(withoutCounts(toFile(current), current)).toEqual(current)
  })

  it('同じ名前は今の ID のまま値を更新し、無いものは足し、ファイルに無いものは残す', () => {
    const file = toFile(sample)
    file.Brand.brand.primary.$extensions['com.whiteboard.modeValues'].dark = '#abcdef'
    file.Brand.brand.accent = { $type: 'color', $value: '#ff0000' }
    delete file.Brand.space
    const next = withoutCounts(file, sample)
    expect(tokenOf(next, 'brand/primary')).toEqual({
      ...sample.tokens[0],
      values: { light: '#ffffff', dark: '#abcdef' },
    })
    expect(tokenOf(next, 'brand/accent').collectionId).toBe('c1')
    expect(tokenOf(next, 'space/sm')).toEqual(sample.tokens[1])
  })

  it('ほかのツールのファイルは、いまある名前の続きになるなら、そこへ入れる', () => {
    const current: TokensData = {
      ...createEmptyTokensData(),
      tokens: [
        {
          id: 'p',
          name: 'color/primary',
          collectionId: 'default',
          type: 'color',
          values: { light: '#000000', dark: '#ffffff' },
        },
      ],
    }
    const file = {
      color: { $type: 'color', primary: { $value: '#ff0000' }, accent: { $value: '#00ff00' } },
      spacing: { sm: { $type: 'dimension', $value: '4px' } },
    }
    const next = withoutCounts(file, current)
    // モードの分かれていない値は、明暗の両方に使う
    expect(tokenOf(next, 'color/primary')).toMatchObject({
      id: 'p',
      values: { light: '#ff0000', dark: '#ff0000' },
    })
    expect(tokenOf(next, 'color/accent').collectionId).toBe('default')
    // 続きになるものが無いまとまりは、新しいコレクションになる
    const spacing = next.collections.find((c) => c.name === 'spacing')!
    expect(tokenOf(next, 'sm').collectionId).toBe(spacing.id)
    // もう一度読み込んでも増えない
    expect(withoutCounts(file, next)).toEqual(next)
  })

  it('モードの名前が書かれた Figma のファイルは、そのモードの値だけを変える', () => {
    const fileOf = (mode: string, $value: string) => ({
      $extensions: { 'com.figma.modeName': mode },
      brand: { $type: 'color', main: { $value } },
    })
    const light = withoutCounts(fileOf('Light', '#ffffff'), createEmptyTokensData())
    const both = withoutCounts(fileOf('Dark', '#000000'), light)
    expect(tokenOf(both, 'main')).toEqual({
      ...tokenOf(light, 'main'),
      values: { light: '#ffffff', dark: '#000000' },
    })
  })

  it('ファイルにしか無いモードを足し、ほかのトークンにも値を入れる', () => {
    const third: TokensData = {
      ...sample,
      modes: [...sample.modes, { id: 'hc', name: '高コントラスト' }],
      tokens: [
        { ...sample.tokens[0], values: { light: '#ffffff', dark: '#000000', hc: '#ff0000' } },
      ],
    }
    const next = withoutCounts(toFile(third), sample)
    expect(next.modes.map((m) => m.id)).toEqual(['light', 'dark', 'hc'])
    expect(next.collections[0].modeIds).toEqual(['light', 'dark', 'hc'])
    expect(tokenOf(next, 'brand/primary').values.hc).toBe('#ff0000')
    expect(tokenOf(next, 'space/sm').values.hc).toBe(4)
  })

  it('名前の書き方が違っても、同じ明るさのモードに入れる', () => {
    const fileOf = (mode: string, $value: string) => ({
      $extensions: { 'com.figma.modeName': mode },
      brand: { $type: 'color', main: { $value } },
    })
    const light = importFromDTCG(fileOf('Light mode', '#ffffff'), createEmptyTokensData())
    const both = importFromDTCG(fileOf('ダークテーマ', '#000000'), light)
    expect(both.unclearCount).toBe(0)
    expect(tokenOf(both, 'main').values).toEqual({ light: '#ffffff', dark: '#000000' })
  })

  it('どちらの値か分からないファイルは、いまある値が変わる数を知らせ、選んだ方だけに入れる', () => {
    const fileOf = ($value: string) => ({ brand: { $type: 'color', main: { $value } } })
    const first = importFromDTCG(fileOf('#ffffff'), createEmptyTokensData())
    // 名前が新しいときと、値が変わらないときは、確かめなくてよい
    expect(first.unclearCount).toBe(0)
    expect(importFromDTCG(fileOf('#ffffff'), first).unclearCount).toBe(0)
    expect(importFromDTCG(fileOf('#000000'), first).unclearCount).toBe(1)
    const valuesOf = (target: 'light' | 'dark' | 'both') => {
      const next = importFromDTCG(fileOf('#000000'), first, target)
      expect(next.unclearCount).toBe(0)
      return tokenOf(next, 'main').values
    }
    expect(valuesOf('light')).toEqual({ light: '#000000', dark: '#ffffff' })
    expect(valuesOf('dark')).toEqual({ light: '#ffffff', dark: '#000000' })
    expect(valuesOf('both')).toEqual({ light: '#000000', dark: '#000000' })
  })

  it('明暗で分かれたまとまりは1つのトークンの値にまとめ、ほかのまとまりはコレクションにする', () => {
    const { importedCount, ...data } = importFromDTCG(
      {
        global: { gap: { $type: 'dimension', $value: '8' } },
        light: { bg: { $type: 'color', $value: '#ffffff' } },
        dark: {
          bg: { $type: 'color', $value: '#000000' },
          glow: { $type: 'color', $value: '#333333' },
        },
        'brand/light': { main: { $type: 'color', $value: '#112233' } },
        'brand/dark': { main: { $type: 'color', $value: '#aabbcc' } },
      },
      createEmptyTokensData()
    )
    expect(importedCount).toBe(4)
    expect(data.collections.map((c) => c.name)).toEqual([
      createEmptyTokensData().collections[0].name,
      'global',
      'brand',
    ])
    expect(tokenOf(data, 'bg')).toMatchObject({
      collectionId: 'default',
      values: { light: '#ffffff', dark: '#000000' },
    })
    // 片方にしか無いものは、もう片方にも同じ値を入れる
    expect(tokenOf(data, 'glow').values).toEqual({ light: '#333333', dark: '#333333' })
    expect(tokenOf(data, 'main').values).toEqual({ light: '#112233', dark: '#aabbcc' })
  })

  it('片方の明るさのまとまりしか無いファイルは、ふつうのコレクションとして読む', () => {
    const data = importFromDTCG(
      { dark: { bg: { $type: 'color', $value: '#000000' } } },
      createEmptyTokensData()
    )
    expect(data.collections.map((c) => c.name)).toContain('dark')
    expect(tokenOf(data, 'bg').values).toEqual({ light: '#000000', dark: '#000000' })
  })
})

describe('書き出す形', () => {
  const leafOf = (data: TokensData) => {
    const file = exportToDTCG(data) as Record<string, Record<string, Record<string, unknown>>>
    return file.Brand.space?.sm as { $value: unknown } | undefined
  }

  it('大きさは単位と組で書き出し、数だけで書いた以前のファイルも読める', () => {
    expect(leafOf(sample)?.$value).toEqual({ value: 4, unit: 'px' })
    const old = importFromDTCG({ Brand: { sm: { $type: 'dimension', $value: 4 } } })
    expect(old.tokens[0]).toMatchObject({ type: 'dimension', values: { light: 4, dark: 4 } })
  })

  it('消したトークン・コレクション・モードは書き出さず、読み込みで上書きもしない', () => {
    const [primary, space] = sample.tokens
    const removed: TokensData = {
      ...sample,
      modes: [...sample.modes, { id: 'hc', name: '高', isRemoved: true }],
      tokens: [primary, { ...space, isRemoved: true }],
    }
    const file = JSON.stringify(exportToDTCG(removed))
    expect(leafOf(removed)).toBeUndefined()
    expect(file).not.toContain('hc')
    const next = importFromDTCG(JSON.parse(JSON.stringify(exportToDTCG(sample))), removed)
    expect(next.tokens.filter((t) => t.name === 'space/sm').map((t) => !!t.isRemoved)).toEqual([
      true,
      false,
    ])
  })
})

describe('明るさの名前の見分け', () => {
  it.each([
    ['Light', 'light'],
    ['light_mode', 'light'],
    ['LightTheme', 'light'],
    ['Day', 'light'],
    ['ライトモード', 'light'],
    ['明るい', 'light'],
    ['DARK', 'dark'],
    ['semantic/dark', 'dark'],
    ['Night theme', 'dark'],
    ['ダークテーマ', 'dark'],
    ['暗い', 'dark'],
    ['light-dark', null],
    ['Mode 1', null],
    ['highlight', null],
    ['ハイライト', null],
    ['説明', null],
  ])('%s は %s', (name, expected) => {
    expect(recognizeMode(name)).toBe(expected)
  })
})
