import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { canvasOf, Device, MemoryFolder, textsOf } from '@/tests/cloudDevices'
import type { ComponentDefinition } from '@/lib/components/componentTypes'
import { CloudError } from '@/lib/sync/cloudError'
import type { DesignToken } from '@/lib/tokens/tokenTypes'

const PHOTO = `data:image/png;base64,${'A'.repeat(6000)}`
const OTHER_PHOTO = `data:image/png;base64,${'B'.repeat(6000)}`
// 数を増やすと、まれな重なり方も確かめられる
const SEED_COUNT = 40
const HOUR = 60 * 60 * 1000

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

const token = (id: string, name: string, light: string, dark = light): DesignToken => ({
  id,
  name,
  collectionId: 'default',
  type: 'color',
  values: { light, dark },
})

let folder: MemoryFolder
let mac: Device
let tablet: Device

beforeEach(() => {
  folder = new MemoryFolder()
  mac = new Device(folder)
  tablet = new Device(folder)
})

const syncAll = async (...devices: Device[]) => {
  for (const device of devices) await device.sync()
}

// 2台が同じ「メモ」を持っている所から始める
const share = async () => {
  mac.write('ページ 1', 'はじめ')
  await syncAll(mac, tablet)
}

describe('初めてつなぐとき', () => {
  it('先につないだ端末のページが、何も描いていない端末にそのまま現れる', async () => {
    mac.write('ページ 1', 'a')
    mac.add('企画', 'b')
    await syncAll(mac, tablet)
    expect(tablet.names).toEqual(['ページ 1', '企画'])
    expect(tablet.texts).toEqual([['a'], ['b']])
  })

  it('どちらの端末にも描いてあれば、どちらも残す', async () => {
    mac.write('ページ 1', 'mac')
    tablet.write('ページ 1', 'tablet')
    await syncAll(mac, tablet, mac)
    expect(tablet.names).toEqual(['ページ 1', 'ページ 1 (2)'])
    expect(tablet.texts).toEqual([['mac'], ['tablet']])
    expect(mac.texts).toEqual(tablet.texts)
    expect(mac.board.pages.map(({ id }) => id)).toEqual(tablet.board.pages.map(({ id }) => id))
  })

  it('以前の版で描いた、版の無いページも送る', async () => {
    mac.update('page-1', { canvasData: canvasOf('昔の'), layers: [] })
    await syncAll(mac, tablet)
    expect(tablet.texts).toEqual([['昔の']])
  })

  it('別々に足した同じ名前のページは、番号を付けて見分けられるようにする', async () => {
    await share()
    mac.add('ページ 2', 'mac')
    tablet.add('ページ 2', 'tablet')
    await syncAll(mac, tablet, mac)
    expect(mac.names.sort()).toEqual(['ページ 1', 'ページ 2', 'ページ 2 (2)'])
  })

  it('描いて消しただけの空のページは、ほかの端末のページに加えない', async () => {
    mac.add('企画', 'a')
    mac.remove('ページ 1')
    tablet.write('ページ 1')
    await syncAll(mac, tablet, mac)
    expect(mac.names).toEqual(['企画'])
    expect(tablet.names).toEqual(['企画'])
  })

  it('どちらも空のままなら、空の1ページのまま変わらない', async () => {
    await syncAll(mac, tablet, mac)
    expect(mac.names).toEqual(['ページ 1'])
    expect(mac.replaceCount).toBe(0)
  })
})

describe('片方だけで変えたとき', () => {
  beforeEach(share)

  it('中身の変更が伝わる', async () => {
    tablet.write('ページ 1', 'はじめ', '続き')
    await syncAll(tablet, mac)
    expect(mac.texts).toEqual([['はじめ', '続き']])
  })

  it('名前・メモ・順番・追加・削除が伝わる', async () => {
    mac.add('B')
    mac.add('C')
    await syncAll(mac, tablet)
    const [a, b, c] = tablet.board.pages
    tablet.board = {
      ...tablet.board,
      pages: [c, { ...a, name: 'A', notes: 'メモ' }, b],
    }
    tablet.add('D')
    tablet.remove('B')
    await syncAll(tablet, mac)
    expect(mac.names).toEqual(['C', 'A', 'D'])
    expect(mac.page('A').notes).toBe('メモ')
    expect(folder.board.pages).toHaveLength(3)
  })

  it('何も変えていなければ、何も送らない', async () => {
    folder.writes = []
    await syncAll(mac, tablet, mac)
    expect(folder.writes).toEqual([])
    expect(mac.replaceCount).toBe(0)
  })

  it('色を決め直しただけの違い（版は同じ）では、送らず、競合にもしない', async () => {
    tablet.update('page-1', { canvasData: canvasOf('はじめ（暗い色）') })
    mac.write('ページ 1', 'はじめ', '続き')
    await syncAll(mac, tablet)
    expect(tablet.names).toEqual(['ページ 1'])
    expect(tablet.texts).toEqual([['はじめ', '続き']])
  })

  it('名前だけを変えたときは、中身のファイルを送り直さない', async () => {
    mac.update('page-1', { name: '新しい名前' })
    folder.writes = []
    await syncAll(mac, tablet)
    expect(folder.writes).toEqual(['board.json'])
    expect(tablet.names).toEqual(['新しい名前'])
  })
})

describe('両方で変えたとき', () => {
  beforeEach(share)

  it('同じページの中身を変えたら、後から合わせた方を別のページにして、どちらも残す', async () => {
    mac.write('ページ 1', 'はじめ', 'mac')
    tablet.write('ページ 1', 'はじめ', 'tablet')
    await mac.sync()
    const { copyCount } = await tablet.sync()
    expect(copyCount).toBe(1)
    await mac.sync()
    expect(tablet.names).toEqual(['ページ 1', 'ページ 1 (2)'])
    expect(tablet.texts).toEqual([
      ['はじめ', 'mac'],
      ['はじめ', 'tablet'],
    ])
    expect(mac.texts).toEqual(tablet.texts)
    // 開いていたページは、手元で描いた方へ移る
    expect(tablet.copies.get('page-1')).toBe(tablet.page('ページ 1 (2)').id)
    // 分けた後は、もう増えない
    await syncAll(mac, tablet, mac, tablet)
    expect(mac.names).toEqual(['ページ 1', 'ページ 1 (2)'])
  })

  it('片方が全部消して、もう片方が描き足していたら、描いてある方だけを残す', async () => {
    mac.write('ページ 1', 'はじめ', 'mac')
    tablet.write('ページ 1')
    await syncAll(mac, tablet, mac)
    expect(tablet.names).toEqual(['ページ 1'])
    expect(mac.texts).toEqual([['はじめ', 'mac']])
    expect(tablet.texts).toEqual(mac.texts)
  })

  it('違うページを変えたら、どちらの変更も1つにまとまる', async () => {
    mac.add('B', 'b')
    await syncAll(mac, tablet)
    mac.write('ページ 1', 'mac')
    tablet.write('B', 'tablet')
    await syncAll(mac, tablet, mac)
    expect(mac.texts).toEqual([['mac'], ['tablet']])
    expect(tablet.texts).toEqual(mac.texts)
  })

  it('片方が中身、もう片方が名前とメモを変えたら、1つのページにまとまる', async () => {
    mac.write('ページ 1', 'mac')
    tablet.update('page-1', { name: '題名', notes: 'メモ' })
    await syncAll(mac, tablet, mac)
    expect(mac.names).toEqual(['題名'])
    expect(mac.page('題名')).toMatchObject({ notes: 'メモ' })
    expect(textsOf(mac.page('題名'))).toEqual(['mac'])
  })

  it('両方でメモを書いたら、続けて残す', async () => {
    mac.update('page-1', { notes: 'mac のメモ' })
    tablet.update('page-1', { notes: 'tablet のメモ' })
    await syncAll(mac, tablet, mac)
    expect(mac.page('ページ 1').notes).toBe('mac のメモ\n\ntablet のメモ')
    await syncAll(tablet, mac)
    expect(tablet.page('ページ 1').notes).toBe('mac のメモ\n\ntablet のメモ')
  })

  it('メモを取り込んだ後にやり直しても、同じ文を重ねない', async () => {
    mac.update(mac.page('ページ 1').id, { notes: 'mac' })
    tablet.update(tablet.page('ページ 1').id, { notes: 'tablet' })
    await mac.sync()
    folder.onWrite = async (name) => {
      if (name !== 'board.json') return
      folder.onWrite = null
      mac.add('B', 'b')
      await mac.sync()
    }
    await syncAll(tablet, mac)
    expect(tablet.page('ページ 1').notes).toBe('mac\n\ntablet')
    expect(mac.page('ページ 1').notes).toBe('mac\n\ntablet')
  })

  it('メモを取り込んだ後、送る前にもう片方がまた変えても、前の文を重ねない', async () => {
    const { id } = mac.page('ページ 1')
    mac.update(id, { notes: 'mac' })
    tablet.update(id, { notes: 'tablet' })
    await mac.sync()
    folder.onWrite = async (name) => {
      if (name !== 'board.json') return
      folder.onWrite = null
      mac.update(id, { notes: 'mac\n\nmac 2' })
      await mac.sync()
    }
    await syncAll(tablet, mac)
    expect(tablet.page('ページ 1').notes).toBe('mac\n\nmac 2\n\ntablet')
    expect(mac.page('ページ 1').notes).toBe('mac\n\nmac 2\n\ntablet')
  })

  it('同じメモに、それぞれ段落を足したら、足した分だけを続ける。片方で消した段落は戻さない', async () => {
    const { id } = mac.page('ページ 1')
    mac.update(id, { notes: '消す\n\n残す' })
    await syncAll(mac, tablet)
    mac.update(id, { notes: '残す\n\nmac' })
    tablet.update(id, { notes: '消す\n\n残す\n\ntablet' })
    await syncAll(mac, tablet, mac)
    expect(tablet.page('ページ 1').notes).toBe('残す\n\nmac\n\ntablet')
    expect(mac.page('ページ 1').notes).toBe('残す\n\nmac\n\ntablet')
  })

  it('片方で消したページを、もう片方で変えていたら残す', async () => {
    mac.add('B', 'b')
    await syncAll(mac, tablet)
    mac.remove('B')
    tablet.write('B', 'b', '続き')
    await syncAll(mac, tablet, mac)
    expect(mac.names).toEqual(['ページ 1', 'B'])
    expect(textsOf(mac.page('B'))).toEqual(['b', '続き'])

    tablet.remove('B')
    mac.write('B', 'もう一度')
    await syncAll(mac, tablet, mac)
    expect(textsOf(tablet.page('B'))).toEqual(['もう一度'])
    await syncAll(tablet, mac)
    expect(tablet.names).toEqual(['ページ 1', 'B'])
  })

  it('最後の1ページどうしを別々に消しても、空のページが1つ残る', async () => {
    mac.add('B', 'b')
    await syncAll(mac, tablet)
    mac.remove('ページ 1')
    tablet.remove('B')
    await syncAll(mac, tablet, mac)
    expect(mac.texts).toEqual([[]])
    expect(tablet.texts).toEqual([[]])
    expect(folder.board.pages).toEqual([])
  })
})

describe('消したものと、届いていないもの', () => {
  beforeEach(share)

  it('手元から無くなっても、消した覚えが無ければ、クラウドから戻す', async () => {
    mac.add('B', 'b')
    await syncAll(mac, tablet)
    // 別のタブの古い内容で上書きされた、など
    tablet.board = { ...tablet.board, pages: tablet.board.pages.slice(0, 1) }
    await syncAll(tablet, mac)
    expect(tablet.names).toEqual(['ページ 1', 'B'])
    expect(mac.names).toEqual(['ページ 1', 'B'])
  })

  it('手元が前の版に戻っていても、新しい内容を上書きしない', async () => {
    const old = tablet.board
    mac.write('ページ 1', '新しい')
    await syncAll(mac, tablet)
    tablet.board = old
    await syncAll(tablet, mac)
    expect(tablet.texts).toEqual([['新しい']])
    expect(mac.texts).toEqual([['新しい']])
  })

  it('控えを失っても、増えたり消えたりしない', async () => {
    mac.write('ページ 1', '新しい')
    await mac.sync()
    tablet.base = null
    await syncAll(tablet, mac)
    expect(tablet.texts).toEqual([['新しい']])
    expect(mac.names).toEqual(['ページ 1'])
  })

  it('クラウドのフォルダを消しても、手元の内容は消えず、もう一度送られる', async () => {
    folder.files.clear()
    await syncAll(mac, tablet)
    expect(mac.texts).toEqual([['はじめ']])
    expect(tablet.names).toEqual(['ページ 1'])
    expect(folder.board.pages).toHaveLength(1)
  })

  it('自分の送った分を、知らずに上書きされても、次に合わせて戻す', async () => {
    const before = new Map(folder.files)
    mac.add('B', 'b')
    await mac.sync()
    const lost = folder.files.get('board.json')
    folder.files.set('board.json', { ...before.get('board.json')!, tag: 'overwritten' })
    tablet.add('C', 'c')
    await tablet.sync()
    expect(folder.files.get('board.json')).not.toEqual(lost)
    await syncAll(mac, tablet)
    expect(mac.names.sort()).toEqual(['B', 'C', 'ページ 1'])
    expect(tablet.names.sort()).toEqual(['B', 'C', 'ページ 1'])
  })
})

describe('途中で変わったとき', () => {
  beforeEach(share)

  it('送る直前にほかの端末が書いたら、取り込んでから送り直す', async () => {
    mac.write('ページ 1', 'mac')
    tablet.add('B', 'b')
    folder.onWrite = async (name) => {
      if (name !== 'board.json') return
      folder.onWrite = null
      await tablet.sync()
    }
    await mac.sync()
    expect(mac.names).toEqual(['ページ 1', 'B'])
    await tablet.sync()
    expect(tablet.texts).toEqual([['mac'], ['b']])
  })

  it('受け取っている間に手元で描いても、消えない', async () => {
    mac.write('ページ 1', 'mac')
    await mac.sync()
    folder.onOpen = (name) => {
      if (!name.startsWith('page-')) return
      folder.onOpen = null
      tablet.write('ページ 1', 'tablet')
    }
    await syncAll(tablet, mac)
    expect(tablet.texts).toEqual([['mac'], ['tablet']])
    expect(mac.texts).toEqual(tablet.texts)
  })

  it('操作の途中では、何も変えずに後回しにする', async () => {
    mac.write('ページ 1', 'mac')
    await mac.sync()
    tablet.isBusy = true
    await expect(tablet.sync()).rejects.toMatchObject({ kind: 'postponed' })
    expect(tablet.texts).toEqual([['はじめ']])
    tablet.isBusy = false
    await tablet.sync()
    expect(tablet.texts).toEqual([['mac']])
  })

  it('途中で通信が切れても、ほかの端末から見える内容は変わらず、つながれば続きから送る', async () => {
    mac.write('ページ 1', 'mac')
    folder.onWrite = (name) => {
      if (name === 'board.json') throw new CloudError('offline')
    }
    await expect(mac.sync()).rejects.toMatchObject({ kind: 'offline' })
    await tablet.sync()
    expect(tablet.texts).toEqual([['はじめ']])
    folder.onWrite = null
    folder.writes = []
    await syncAll(mac, tablet)
    expect(folder.writes).toEqual(['board.json'])
    expect(tablet.texts).toEqual([['mac']])
  })
})

describe('読めないもの', () => {
  beforeEach(share)

  it('中身のファイルが足りないページは飛ばし、ほかは合わせる。手元からもクラウドからも消さない', async () => {
    mac.write('ページ 1', '読めない')
    mac.add('B', 'b')
    await mac.sync()
    const { file } = folder.board.pages[0]
    const saved = folder.files.get(file)!
    folder.files.delete(file)
    await expect(tablet.sync()).rejects.toMatchObject({ kind: 'partial' })
    expect(tablet.texts).toEqual([['はじめ'], ['b']])
    expect(folder.board.pages.map(({ name }) => name)).toEqual(['ページ 1', 'B'])
    // 後から読めるようになれば、取り込む
    folder.files.set(file, saved)
    await tablet.sync()
    expect(tablet.texts).toEqual([['読めない'], ['b']])
  })

  it('読めないページを手元で変えていたら、別のページとして残す', async () => {
    mac.write('ページ 1', '読めない')
    await mac.sync()
    folder.files.delete(folder.board.pages[0].file)
    tablet.write('ページ 1', 'tablet')
    await expect(tablet.sync()).rejects.toMatchObject({ kind: 'partial' })
    expect(tablet.texts).toEqual([['tablet']])
    expect(folder.board.pages).toHaveLength(2)
    await mac.sync()
    expect(mac.texts).toEqual([['tablet'], ['読めない']])
  })

  it('受け取る直前に無くなったファイルも、足りないものとして扱う', async () => {
    mac.write('ページ 1', '読めない')
    mac.add('B', 'b')
    await mac.sync()
    const { file } = folder.board.pages[0]
    const { open } = folder
    folder.open = async (name) => {
      const item = await open(name)
      const readText = () => Promise.reject(new CloudError('missing'))
      return item && name === file ? { ...item, readText } : item
    }
    await expect(tablet.sync()).rejects.toMatchObject({ kind: 'partial' })
    expect(tablet.texts).toEqual([['はじめ'], ['b']])
  })

  it('手元で消した後に、ほかの端末が変えたページを読めなくても、クラウドからは消さない', async () => {
    mac.setComponents([component('c1', 'ボタン', 1)])
    await syncAll(mac, tablet)
    tablet.add('C', 'c')
    tablet.remove('ページ 1')
    tablet.setComponents([])
    mac.write('ページ 1', '読めない')
    mac.setComponents([component('c1', 'ボタン', 5, 'y')])
    await mac.sync()
    const files = [folder.board.pages[0].file, folder.board.components[0].file]
    const saved = files.map((file) => folder.files.get(file)!)
    files.forEach((file) => folder.files.delete(file))
    await expect(tablet.sync()).rejects.toMatchObject({ kind: 'partial' })
    expect(folder.board.pages.map(({ name }) => name).sort()).toEqual(['C', 'ページ 1'])
    expect(folder.board.components).toHaveLength(1)
    files.forEach((file, i) => folder.files.set(file, saved[i]))
    await tablet.sync()
    expect(textsOf(tablet.page('ページ 1'))).toEqual(['読めない'])
    expect(tablet.board.components).toEqual([component('c1', 'ボタン', 5, 'y')])
  })

  it('一覧のトークンが1つでも壊れていたら、消えたことにせず、書きもしない', async () => {
    mac.setTokens(token('t1', 'color/a', '#111111'), token('t2', 'color/b', '#222222'))
    await syncAll(mac, tablet)
    const board = folder.files.get('board.json')!
    const text = board.text.replace('"light":"#111111"', '"light":null')
    folder.files.set('board.json', { ...board, text, tag: 'broken' })
    tablet.write('ページ 1', 'tablet')
    await expect(tablet.sync()).rejects.toMatchObject({ kind: 'failed' })
    expect(tablet.board.tokens.tokens).toHaveLength(2)
    expect(folder.files.get('board.json')?.text).toBe(text)
  })

  it('壊れた一覧や、新しい版のアプリの一覧には書かない', async () => {
    mac.write('ページ 1', 'mac')
    const board = folder.files.get('board.json')!
    folder.files.set('board.json', { ...board, text: '{', tag: 'broken' })
    await expect(mac.sync()).rejects.toMatchObject({ kind: 'failed' })
    const newer = JSON.stringify({ ...(JSON.parse(board.text) as object), format: 2 })
    folder.files.set('board.json', { ...board, text: newer, tag: 'newer' })
    await expect(mac.sync()).rejects.toMatchObject({ kind: 'newer' })
    expect(folder.files.get('board.json')?.text).toBe(newer)
    expect(mac.texts).toEqual([['mac']])
  })
})

describe('写真', () => {
  it('写真は1度だけ送り、描き足しただけでは送り直さず、受け取り直しもしない', async () => {
    mac.write('ページ 1', PHOTO)
    mac.add('B', PHOTO)
    await syncAll(mac, tablet)
    expect(folder.writes.filter((name) => name.startsWith('image-'))).toHaveLength(1)
    expect(tablet.texts).toEqual([[PHOTO], [PHOTO]])
    const page = folder.board.pages[0]
    expect(folder.files.get(page.file)?.text).not.toContain('AAAA')

    folder.writes = []
    folder.reads = []
    mac.write('ページ 1', PHOTO, OTHER_PHOTO)
    await syncAll(mac, tablet)
    expect(folder.writes.filter((name) => name.startsWith('image-'))).toHaveLength(1)
    expect(folder.reads.filter((name) => name.startsWith('image-'))).toHaveLength(1)
    expect(tablet.texts[0]).toEqual([PHOTO, OTHER_PHOTO])
  })

  it('写真の置き場所と同じ形の文字を書いていても、写真に変わらない', async () => {
    mac.write('ページ 1', PHOTO)
    await mac.sync()
    const [name] = folder.board.pages[0].images
    const text = `twb-image:${name}`
    mac.write('ページ 1', PHOTO, text)
    await syncAll(mac, tablet)
    expect(tablet.texts).toEqual([[PHOTO, text]])
  })
})

describe('使わなくなったファイル', () => {
  afterEach(() => vi.restoreAllMocks())

  it('送っている途中で長く止まっても、片付けられたファイルを一覧に載せない', async () => {
    await share()
    mac.write('ページ 1', 'a')
    mac.add('B', 'b')
    const start = Date.now()
    let pageCount = 0
    folder.onWrite = async (name) => {
      if (name.startsWith('page-')) pageCount += 1
      // 1枚目を置いた後で端末が眠り、2時間後に続きから送る
      if (name.startsWith('page-') && pageCount === 2) {
        folder.now += 2 * HOUR
        vi.spyOn(Date, 'now').mockReturnValue(start + 2 * HOUR)
      }
      if (name === 'board.json') await tablet.sync()
    }
    await mac.sync()
    folder.onWrite = null
    expect(folder.board.pages.every(({ file }) => folder.files.has(file))).toBe(true)
    await tablet.sync()
    expect(tablet.texts).toEqual([['a'], ['b']])
  })

  it('一覧を送る直前に長く止まっても、片付けられたファイルを載せない', async () => {
    await share()
    mac.write('ページ 1', 'a')
    const start = Date.now()
    folder.onWrite = async (name) => {
      if (name !== 'board.json') return
      folder.onWrite = null
      folder.now += 2 * HOUR
      vi.spyOn(Date, 'now').mockReturnValue(start + 2 * HOUR)
      // ほかの端末が、一覧を変えずにファイルだけを置き、別の端末が片付ける
      await folder.write('page-22222222-2222-4222-8222-222222222222.json', '{}')
      await tablet.sync()
    }
    await mac.sync()
    expect(folder.files.has(folder.board.pages[0].file)).toBe(true)
    await tablet.sync()
    expect(tablet.texts).toEqual([['a']])
  })

  it('一覧を書けたのに返事だけが届かなかったときも、後で続きから送れる', async () => {
    await share()
    mac.write('ページ 1', 'a')
    const { write } = folder
    folder.write = async (name, ...rest) => {
      const tag = await write(name, ...rest)
      if (name === 'board.json') throw new CloudError('offline')
      return tag
    }
    await expect(mac.sync()).rejects.toMatchObject({ kind: 'offline' })
    folder.write = write
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 2 * HOUR)
    mac.add('B', 'b')
    await syncAll(mac, tablet)
    expect(tablet.texts).toEqual([['a'], ['b']])
  })

  it('1時間より前の、どこからも使われていないものだけを消す', async () => {
    mac.write('ページ 1', PHOTO)
    await mac.sync()
    const [old] = folder.board.pages
    folder.files.set('memo.txt', { text: '', tag: 'x', modifiedAt: 0 })
    mac.write('ページ 1', 'a')
    await mac.sync()
    expect(folder.files.has(old.file)).toBe(true)

    folder.now += 2 * HOUR
    // 開き直した端末は、その日の最初の片付けをする
    const reopened = new Device(folder)
    reopened.write('ページ 1', 'b')
    await reopened.sync()
    expect(folder.files.has(old.file)).toBe(false)
    expect(folder.files.has(old.images[0])).toBe(false)
    expect(folder.files.has('memo.txt')).toBe(true)
    expect(folder.board.pages.every(({ file }) => folder.files.has(file))).toBe(true)
  })
})

describe('部品とトークン', () => {
  beforeEach(share)

  it('部品の追加・変更・名前・削除が伝わる', async () => {
    mac.setComponents([component('c1', 'ボタン', 1), component('c2', 'カード', 1)])
    await syncAll(mac, tablet)
    expect(tablet.board.components.map(({ name }) => name)).toEqual(['ボタン', 'カード'])
    tablet.setComponents([component('c1', '丸ボタン', 5, 'y')])
    await syncAll(tablet, mac)
    expect(mac.board.components).toEqual([component('c1', '丸ボタン', 5, 'y')])
  })

  it('両方で変えた部品は、新しい方にそろう。名前の変更は、それとは別に残る', async () => {
    mac.setComponents([component('c1', 'ボタン', 1)])
    await syncAll(mac, tablet)
    mac.setComponents([component('c1', 'ボタン', 20, 'mac')])
    tablet.setComponents([component('c1', '丸ボタン', 10, 'tablet')])
    await syncAll(tablet, mac, tablet)
    expect(mac.board.components).toEqual([component('c1', '丸ボタン', 20, 'mac')])
    expect(tablet.board.components).toEqual(mac.board.components)
  })

  it('取り消しで前の版に戻した部品も伝わる', async () => {
    mac.setComponents([component('c1', 'ボタン', 1)])
    await syncAll(mac, tablet)
    mac.setComponents([component('c1', 'ボタン', 9, 'y')])
    await syncAll(mac, tablet)
    mac.setComponents([component('c1', 'ボタン', 1)])
    await syncAll(mac, tablet)
    expect(tablet.board.components).toEqual([component('c1', 'ボタン', 1)])
  })

  it('トークンの追加・値の変更・削除の印が伝わり、両方の変更がまとまる', async () => {
    const { tokens } = mac.board
    mac.board = {
      ...mac.board,
      tokens: {
        ...tokens,
        tokens: [token('t1', 'color/a', '#111111'), token('t2', 'color/b', '#222222')],
      },
    }
    await syncAll(mac, tablet)
    const [t1, t2] = tablet.board.tokens.tokens
    tablet.board = {
      ...tablet.board,
      tokens: {
        ...tablet.board.tokens,
        tokens: [{ ...t1, values: { light: '#333333', dark: '#333333' } }, t2],
      },
    }
    mac.board = {
      ...mac.board,
      tokens: { ...mac.board.tokens, tokens: [t1, { ...t2, isRemoved: true }] },
    }
    await syncAll(mac, tablet, mac)
    expect(mac.board.tokens.tokens).toEqual([
      { ...t1, values: { light: '#333333', dark: '#333333' } },
      { ...t2, isRemoved: true },
    ])
    expect(tablet.board.tokens).toEqual(mac.board.tokens)
  })

  it('別のコレクションに、同じ名前と値のトークンを足しても、1つにまとめない', async () => {
    mac.setTokens(token('t1', 'color/primary', '#112233'))
    await syncAll(mac, tablet)
    const { tokens } = mac.board
    const other = { ...token('t2', 'color/primary', '#112233'), collectionId: 'other' }
    mac.board = {
      ...mac.board,
      tokens: {
        ...tokens,
        collections: [...tokens.collections, { id: 'other', name: '別の案', modeIds: [] }],
        tokens: [...tokens.tokens, other],
      },
    }
    await syncAll(mac, tablet)
    for (const device of [mac, tablet]) {
      const places = device.board.tokens.tokens.map(({ id, collectionId }) => [id, collectionId])
      expect(places).toEqual([
        ['t1', 'default'],
        ['t2', 'other'],
      ])
    }
  })

  it('両方で同じトークンを作ったら1つにまとめ、使っている要素も読み替える', async () => {
    mac.setTokens(token('from-mac', 'color/primary', '#112233'))
    tablet.setTokens(token('from-tablet', 'color/primary', '#112233'))
    const page = tablet.add('B', 'b')
    tablet.update(page.id, {
      canvasData: JSON.stringify({
        objects: [{ type: 'rect', text: 'b', data: { tokenRefs: { fill: 'from-tablet' } } }],
      }),
    })
    await syncAll(mac, tablet, mac)
    expect(mac.board.tokens.tokens.map(({ id }) => id)).toEqual(['from-mac'])
    expect(tablet.board.tokens).toEqual(mac.board.tokens)
    expect(mac.page('B').canvasData).toContain('from-mac')
    expect(mac.page('B').canvasData).not.toContain('from-tablet')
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

  it.each(Array.from({ length: SEED_COUNT }, (_, i) => i + 1))(
    '描いたものは消えず、最後はどの端末も同じになる（%i）',
    async (seed) => {
      const random = createRandom(seed * 7919)
      const devices = [mac, tablet, new Device(folder)]
      const running = new Map<Device, Promise<unknown>>()
      // 偶数の回は、合わせている途中でも、描いたり、ほかの端末が合わせたりする
      const isOverlapped = seed % 2 === 0
      const wait = async () => {
        for (let i = random(4); isOverlapped && i > 0; i -= 1) await Promise.resolve()
      }
      folder.onWrite = wait
      folder.onOpen = wait
      const startSync = (device: Device) => {
        const task = device
          .sync()
          .catch((error: CloudError) => expect(error.kind).toBe('postponed'))
          .finally(() => running.delete(device))
        running.set(device, task)
        return task
      }
      // 描いたもののうち、描いてある所を見たうえでページごと消したもの以外は、どこかに残っているはず
      const drawn = new Set<string>()
      let count = 0
      const draw = () => {
        count += 1
        drawn.add(`s${count}`)
        return `s${count}`
      }
      for (let step = 0; step < 60; step += 1) {
        const device = devices[random(devices.length)]
        const { pages } = device.board
        const page = pages[random(pages.length)]
        const action = random(10)
        if (action < 4) device.write(page.name, ...textsOf(page), draw())
        else if (action === 4) device.add(`P${count}`, draw())
        else if (action === 5 && pages.length > 1) {
          textsOf(page).forEach((text) => drawn.delete(text))
          device.remove(page.name)
        } else if (action === 6) {
          const rest = pages.filter((p) => p !== page)
          rest.splice(random(pages.length), 0, page)
          device.board = { ...device.board, pages: rest }
        } else if (!running.has(device)) {
          const task = startSync(device)
          if (!isOverlapped) await task
        }
        for (let i = random(30); isOverlapped && i > 0; i -= 1) await Promise.resolve()
      }
      await Promise.all(running.values())
      await syncAll(...devices, ...devices)
      const [first, ...others] = devices.map(({ board }) => board)
      others.forEach((board) => expect(board.pages).toEqual(first.pages))
      const left = new Set(first.pages.flatMap(textsOf))
      expect([...drawn].filter((text) => !left.has(text))).toEqual([])
      expect(new Set(first.pages.map(({ name }) => name)).size).toBe(first.pages.length)
      // もう変わらない
      folder.writes = []
      await syncAll(...devices)
      expect(folder.writes).toEqual([])
    }
  )
})
