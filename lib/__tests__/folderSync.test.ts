import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ComponentDefinition } from '@/lib/components/componentTypes'
import type { CloudError } from '@/lib/sync/cloudError'
import { readDeviceBoard, type DeviceBoard } from '@/lib/sync/deviceBoard'
import type { DesignToken } from '@/lib/tokens/tokenTypes'
import { FolderDevice, textsOf } from '@/tests/cloudDevices'
import { SyncApp } from '@/tests/syncApp'

const PHOTO = `data:image/png;base64,${'A'.repeat(6000)}`
const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE
// 数を増やすと、まれな重なり方も確かめられる
const SEED_COUNT = 60

const component = (id: string, name: string, version: number, text = 'x'): ComponentDefinition => ({
  id,
  name,
  version,
  lockAspect: false,
  width: 10,
  height: 10,
  thumbnail: '',
  node: { type: 'group', objects: [{ type: 'textbox', text }] },
})

const token = (id: string, name: string, color: string): DesignToken => ({
  id,
  name,
  collectionId: 'default',
  type: 'color',
  values: { light: color, dark: color },
})

let app: SyncApp
let mac: FolderDevice
let pc: FolderDevice

beforeEach(() => {
  app = new SyncApp()
  mac = new FolderDevice(app.addDisk())
  pc = new FolderDevice(app.addDisk())
})

// 合わせてから、同期アプリがファイルを届ける
const syncAll = async (...devices: FolderDevice[]) => {
  for (const device of devices) {
    await device.sync()
    app.transferAll()
  }
}

const share = async () => {
  mac.write('ページ 1', 'はじめ')
  await syncAll(mac, pc, mac)
}

const boardsOf = ({ disk }: FolderDevice): DeviceBoard[] =>
  [...disk.lists.files.values()].map(({ text }) => readDeviceBoard(text))

const listNameOf = ({ base }: FolderDevice): string => `board-${base?.device}.json`

const expectSame = () => {
  expect(pc.board).toEqual(mac.board)
  // 1つのファイルを2台で書き換えると、同期アプリが「競合コピー」を作る
  expect(app.clashes).toEqual([])
}

describe('届ける', () => {
  it('描いたものが、ほかの端末に現れる', async () => {
    mac.write('ページ 1', 'a', PHOTO)
    mac.add('企画', 'b')
    mac.setComponents([component('c1', 'ボタン', 1)])
    mac.setTokens(token('t1', 'color/a', '#111111'))
    await syncAll(mac, pc)
    expect(pc.names).toEqual(['ページ 1', '企画'])
    expect(pc.texts).toEqual([['a', PHOTO], ['b']])
    expectSame()
  })

  it('続きを描く・名前を変える・並べ替える・消すことも伝わる', async () => {
    mac.write('ページ 1', 'a')
    mac.add('企画', 'b')
    mac.add('下書き', 'c')
    await syncAll(mac, pc, mac)
    pc.write('ページ 1', 'a', 'a2')
    pc.update(pc.page('企画').id, { name: '計画', notes: 'メモ' })
    pc.remove('下書き')
    pc.board = { ...pc.board, pages: [...pc.board.pages].reverse() }
    await syncAll(pc, mac)
    expect(mac.names).toEqual(['計画', 'ページ 1'])
    expect(mac.page('計画').notes).toBe('メモ')
    expect(mac.texts).toEqual([['b'], ['a', 'a2']])
    expectSame()
  })

  it('変えていなければ、ファイルを書かない', async () => {
    await share()
    const { lists, files } = mac.disk
    lists.writes = []
    files.writes = []
    await mac.sync()
    await mac.reopen().sync()
    expect([...lists.writes, ...files.writes]).toEqual([])
  })

  it('どの端末も、自分の一覧だけを書く', async () => {
    await share()
    pc.write('ページ 1', 'pc')
    await syncAll(pc, mac)
    expect(new Set(mac.disk.lists.writes)).toEqual(new Set([listNameOf(mac)]))
    expect(new Set(pc.disk.lists.writes)).toEqual(new Set([listNameOf(pc)]))
  })
})

describe('届くまでの間に、両方で変えたとき', () => {
  beforeEach(share)

  const syncBoth = async () => {
    await mac.sync()
    await pc.sync()
    app.transferAll()
    await syncAll(mac, pc, mac)
  }

  it('同じページを描いていたら、後から描いた方を残し、もう片方を別のページにする', async () => {
    mac.write('ページ 1', 'はじめ', 'mac')
    pc.write('ページ 1', 'はじめ', 'pc')
    await syncBoth()
    expect(mac.names).toEqual(['ページ 1', 'ページ 1 (2)'])
    expect(mac.texts.map((texts) => texts[1]).sort()).toEqual(['mac', 'pc'])
    expectSame()
  })

  it('片方が消したページを、もう片方が描いていたら残す', async () => {
    mac.add('企画', 'b')
    await syncAll(mac, pc)
    mac.remove('企画')
    pc.write('企画', 'b', 'b2')
    await syncBoth()
    expect(mac.page('企画')).toEqual(pc.page('企画'))
    expect(textsOf(mac.page('企画'))).toEqual(['b', 'b2'])
    expectSame()
  })

  it('別々の所を変えていれば、どちらもそのまままとまる', async () => {
    mac.update('page-1', { name: '表紙' })
    pc.write('ページ 1', 'はじめ', 'pc')
    mac.add('A', 'a')
    pc.add('B', 'b')
    await syncBoth()
    expect(new Set(mac.names)).toEqual(new Set(['表紙', 'A', 'B']))
    expect(textsOf(mac.page('表紙'))).toEqual(['はじめ', 'pc'])
    expectSame()
  })

  it('両方でメモを書いていたら、どちらの段落も残す', async () => {
    mac.update('page-1', { notes: 'mac のメモ' })
    pc.update('page-1', { notes: 'pc のメモ' })
    await syncBoth()
    expect(mac.page('ページ 1').notes?.split(/\n+/).sort()).toEqual(['mac のメモ', 'pc のメモ'])
    expectSame()
  })

  it('別々に作った、同じ名前のページは、番号で見分けられるようにする', async () => {
    mac.add('企画', 'mac')
    pc.add('企画', 'pc')
    await syncBoth()
    expect([...mac.names].sort()).toEqual(['ページ 1', '企画', '企画 (2)'])
    expectSame()
  })

  it('部品は新しい版に、トークンは後から変えた値にそろい、消したトークンは戻らない', async () => {
    mac.setComponents([component('c1', 'ボタン', 1)])
    mac.setTokens(token('t1', 'color/a', '#111111'), token('t2', 'color/b', '#222222'))
    await syncAll(mac, pc, mac)
    mac.setComponents([component('c1', 'ボタン', 20, 'mac')])
    pc.setComponents([component('c1', '丸ボタン', 10, 'pc')])
    const [t1, t2] = mac.board.tokens.tokens
    mac.setTokens(t1, { ...t2, isRemoved: true })
    pc.setTokens(token('t1', 'color/a', '#333333'), t2)
    await syncBoth()
    expect(mac.board.components).toEqual([component('c1', '丸ボタン', 20, 'mac')])
    expect(mac.board.tokens.tokens).toEqual([
      token('t1', 'color/a', '#333333'),
      { ...t2, isRemoved: true },
    ])
    expectSame()
  })
})

describe('ファイルが順番どおりに届かないとき', () => {
  it('一覧だけが先に届いたら、中身がそろうまで待つ', async () => {
    await share()
    mac.write('ページ 1', 'はじめ', '続き')
    await mac.sync()
    const list = `lists/${listNameOf(mac)}`
    app.transfer(mac.disk, list)
    app.transfer(pc.disk, list)
    pc.add('B', 'b')
    await expect(pc.sync()).rejects.toMatchObject({ kind: 'partial' })
    expect(textsOf(pc.page('ページ 1'))).toEqual(['はじめ'])
    // 待っている間も、この端末で描いたものは送る
    expect(boardsOf(pc).find(({ device }) => device === pc.base?.device)?.pages).toHaveLength(2)
    app.transferAll()
    await syncAll(pc, mac)
    expect(textsOf(pc.page('ページ 1'))).toEqual(['はじめ', '続き'])
    expectSame()
  })

  it('同期アプリが別名で残した一覧は読まず、ほかの内容はそろえる', async () => {
    await share()
    const { files } = pc.disk.lists
    const own = files.get(listNameOf(mac))!
    files.set(listNameOf(mac).replace('.json', ' 2.json'), { ...own, text: '{' })
    mac.write('ページ 1', 'はじめ', '続き')
    await syncAll(mac, pc)
    expect(pc.board).toEqual(mac.board)
  })

  it('壊れた一覧があれば知らせ、直ったら続ける', async () => {
    await share()
    mac.write('ページ 1', 'はじめ', '続き')
    await syncAll(mac)
    const { files } = pc.disk.lists
    const placed = files.get(listNameOf(mac))!
    files.set(listNameOf(mac), { ...placed, text: placed.text.slice(0, 100), tag: 'broken' })
    await expect(pc.sync()).rejects.toMatchObject({ kind: 'partial' })
    expect(pc.names).toEqual(['ページ 1'])
    files.set(listNameOf(mac), placed)
    await pc.sync()
    expect(textsOf(pc.page('ページ 1'))).toEqual(['はじめ', '続き'])
  })
})

describe('控えやファイルを失ったとき', () => {
  beforeEach(share)

  it('控えが無くなったら、変えていないページは増やさず、変えたページは前の内容も残す', async () => {
    mac.add('A', 'a')
    await syncAll(mac, pc)
    mac.write('A', 'a', 'a2')
    mac.base = null
    await syncAll(mac.reopen(), pc)
    expect(pc.names).toEqual(['ページ 1', 'A', 'A (2)'])
    expect(pc.texts.slice(1).sort()).toEqual([['a'], ['a', 'a2']])
  })

  it('一覧が壊れても、手元の内容から書き直す', async () => {
    const { files } = mac.disk.lists
    const name = listNameOf(mac)
    files.set(name, { ...files.get(name)!, text: '{', tag: 'broken' })
    mac.add('B', 'b')
    const next = mac.reopen()
    await expect(next.sync()).rejects.toMatchObject({ kind: 'partial' })
    expect(next.base?.device).not.toBe(mac.base?.device)
    expect(next.texts).toEqual([['はじめ'], ['b']])
  })

  it('フォルダを空にされたら、手元の内容を置き直す', async () => {
    mac.disk.lists.files.clear()
    mac.disk.files.files.clear()
    const next = mac.reopen()
    await syncAll(next, pc, next)
    expect(boardsOf(next)).toHaveLength(2)
    expect(next.texts).toEqual([['はじめ']])
    expect(pc.board).toEqual(next.board)
  })
})

describe('片付け', () => {
  let now: number
  // 時計を進める。ファイルの時刻も合わせる
  const pass = (ms: number) => {
    now += ms
    for (const { disk } of [mac, pc]) {
      disk.lists.now = now
      disk.files.now = now
    }
  }

  beforeEach(async () => {
    now = 1_800_000_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    pass(0)
    await share()
    return () => vi.restoreAllMocks()
  })

  it('一覧に載っているのに無くなった中身を、手元から置き直す', async () => {
    const names = [...mac.disk.files.files.keys()]
    mac.disk.files.files.clear()
    pass(11 * MINUTE)
    await mac.sync()
    expect([...mac.disk.files.files.keys()]).toEqual(names)
  })

  it('使わなくなった自分のファイルを、時間をおいて消す', async () => {
    const [old] = mac.disk.files.files.keys()
    mac.write('ページ 1', 'はじめ', '続き')
    await syncAll(mac, pc, mac)
    for (let i = 0; i < 8; i += 1) {
      pass(11 * MINUTE)
      mac.add(`P${i}`, 'x')
      await syncAll(mac, pc)
    }
    expect(mac.disk.files.files.has(old)).toBe(false)
    expectSame()
  })

  it('長く使っていない端末の一覧を消しても、その端末が後で変えたものは届く', async () => {
    pc.write('ページ 1', 'はじめ', 'pc')
    await syncAll(pc, mac)
    const name = listNameOf(pc)
    pass(40 * DAY)
    mac.add('A', 'a')
    await mac.sync()
    pass(11 * MINUTE)
    await mac.sync()
    expect(mac.disk.lists.files.has(name)).toBe(false)
    app.transferAll()

    pc.write('ページ 1', 'はじめ', 'pc', 'pc2')
    await syncAll(pc, mac, pc)
    expect(mac.names).toEqual(['ページ 1', 'A'])
    expect(textsOf(mac.page('ページ 1'))).toEqual(['はじめ', 'pc', 'pc2'])
    expectSame()
  })

  it('片付ける直前に届いた、まだ取り込んでいない一覧は消さない', async () => {
    const name = listNameOf(pc)
    const { lists, files } = mac.disk
    const { modifiedAt } = lists.files.get(name)!
    pc.write('ページ 1', 'はじめ', 'pc')
    await pc.sync()
    pass(40 * DAY)
    mac.add('B', 'b')
    const listFiles = files.list
    files.list = async () => {
      app.transferAll()
      // 同期アプリは、書いた端末での時刻のまま届ける
      lists.files.set(name, { ...lists.files.get(name)!, modifiedAt })
      return listFiles()
    }
    await mac.sync()
    files.list = listFiles
    expect(lists.files.has(name)).toBe(true)
    await mac.sync()
    expect(textsOf(mac.page('ページ 1'))).toEqual(['はじめ', 'pc'])
  })

  it('一覧を片付けられた端末が、ほかの端末の中身を待っていても、消したページは戻らない', async () => {
    mac.add('A', 'a')
    await syncAll(mac, pc, mac)
    mac.remove('A')
    pass(40 * DAY)
    mac.add('B', 'b')
    await mac.sync()
    expect(mac.disk.lists.files.has(listNameOf(pc))).toBe(false)
    // 一覧だけが先に届く
    for (const path of app.pending(mac.disk)) app.transfer(mac.disk, path)
    for (const path of app.pending(pc.disk)) {
      if (path.startsWith('lists/')) app.transfer(pc.disk, path)
    }
    await expect(pc.sync()).rejects.toMatchObject({ kind: 'partial' })
    app.transferAll()
    await syncAll(pc, mac, pc)
    expect(mac.names).toEqual(['ページ 1', 'B'])
    expectSame()
  })

  it('前に届いていた中身が無くなったら、置き直すまで、そろったことにしない', async () => {
    const third = new FolderDevice(app.addDisk())
    app.transferAll()
    await syncAll(third, mac, pc)
    mac.write('ページ 1', 'はじめ', '続き')
    await syncAll(mac, pc)
    mac.disk.files.files.clear()
    app.transferAll()
    mac.update('page-1', { name: '名前' })
    await syncAll(mac)
    await expect(pc.sync()).rejects.toMatchObject({ kind: 'partial' })
    pass(11 * MINUTE)
    await syncAll(mac, pc, third)
    expect(third.texts).toEqual([['はじめ', '続き']])
    expectSame()
  })
})

describe('でたらめな順で使っても', () => {
  const createRandom = (seed: number) => {
    let state = seed
    return (max: number) => {
      state = (state * 1103515245 + 12345) % 2147483648
      return Math.floor((state / 2147483648) * max)
    }
  }

  // ファイルが1つずつ、遅れたり入れ替わったりして届く中で、2〜4台を使う
  const play = async (seed: number) => {
    const random = createRandom(seed * 7919)
    const devices = Array.from({ length: 2 + (seed % 3) }, () => new FolderDevice(app.addDisk()))
    // 端末の時計は、互いにずれている
    const offsets = devices.map(() => (random(3) - 1) * random(100) * MINUTE)
    let clock = 1_800_000_000_000
    let active = 0
    vi.spyOn(Date, 'now').mockImplementation(() => clock + offsets[active])

    // 描いたもののうち、描いてある所を見たうえでページごと消したもの以外は、どこかに残っているはず
    const drawn = new Set<string>()
    let count = 0
    const draw = () => {
      count += 1
      drawn.add(`s${count}`)
      return `s${count}`
    }
    const sync = async (i: number) => {
      active = i
      clock += random(3) * 500
      devices[i].disk.lists.now = clock
      devices[i].disk.files.now = clock
      await devices[i].sync().catch((error: CloudError) => expect(error.kind).toBe('partial'))
    }
    const changeComponents = (device: FolderDevice, step: number) => {
      const list = device.board.components
      const target = list[random(list.length)]
      const next = component(`c${step}`, `C${step}`, Date.now(), `${step}`)
      if (!target || random(3) === 0) device.setComponents([...list, next])
      else if (random(3) === 0) device.setComponents(list.filter((c) => c !== target))
      else {
        const version = Math.max(target.version + 1, Date.now())
        const changed = component(target.id, target.name, version, `${step}`)
        device.setComponents(list.map((c) => (c === target ? changed : c)))
      }
    }
    const changeTokens = (device: FolderDevice, step: number) => {
      const list = device.board.tokens.tokens
      const target = list[random(list.length)]
      const next = token(`t${step}`, `T${step}`, `#${100000 + step}`)
      if (!target || random(3) === 0) device.setTokens(...list, next)
      else if (random(3) === 0) {
        device.setTokens(
          ...list.map((t) => (t === target ? { ...t, isRemoved: true as const } : t))
        )
      } else {
        device.setTokens(...list.map((t) => (t === target ? { ...t, values: next.values } : t)))
      }
    }

    for (let step = 0; step < 80; step += 1) {
      const i = random(devices.length)
      active = i
      clock += 7
      const device = devices[i]
      const { pages } = device.board
      const page = pages[random(pages.length)]
      const action = random(20)
      if (action < 3) device.write(page.name, ...textsOf(page), draw())
      else if (action === 3) device.add(`P${count}`, draw())
      else if (action === 4 && pages.length > 1) {
        textsOf(page).forEach((text) => drawn.delete(text))
        device.remove(page.name)
      } else if (action === 5) {
        const rest = pages.filter((p) => p !== page)
        rest.splice(random(pages.length), 0, page)
        device.board = { ...device.board, pages: rest }
      } else if (action === 6) device.update(page.id, { name: `N${step}` })
      else if (action === 7) device.update(page.id, { notes: `メモ ${step}` })
      else if (action === 8) devices[i] = device.reopen()
      else if (action < 11) await sync(i)
      else if (action === 11) changeComponents(device, step)
      else if (action === 12) changeTokens(device, step)
      else if (action === 13) device.write(page.name, ...textsOf(page), PHOTO)
      else if (action === 14) clock += random(2) * 45 * MINUTE
      else if (action === 15 && seed % 2 === 0 && random(4) === 0) device.base = null
      else {
        for (let rest = random(6); rest > 0; rest -= 1) {
          const paths = app.pending(device.disk)
          if (paths.length > 0) app.transfer(device.disk, paths[random(paths.length)])
        }
      }
    }
    for (let round = 0; round < 5; round += 1) {
      for (let i = 0; i < devices.length; i += 1) {
        clock += 11 * MINUTE
        app.transferAll()
        await sync(i)
      }
    }
    app.transferAll()
    return { devices, drawn }
  }

  beforeEach(() => () => void vi.restoreAllMocks())

  it.each(Array.from({ length: SEED_COUNT }, (_, i) => i + 1))(
    '描いたものは消えず、最後はどの端末も同じになる（%i）',
    async (seed) => {
      const { devices, drawn } = await play(seed)
      const [first, ...others] = devices.map(({ board }) => board)
      others.forEach((board) => expect(board).toEqual(first))
      const left = new Set(first.pages.flatMap(textsOf))
      expect([...drawn].filter((text) => !left.has(text))).toEqual([])
      expect(app.clashes).toEqual([])
      // もう変わらない
      for (const device of devices) {
        const { lists, files } = device.disk
        lists.writes = []
        files.writes = []
        await device.sync()
        expect([...lists.writes, ...files.writes]).toEqual([])
      }
    }
  )
})
