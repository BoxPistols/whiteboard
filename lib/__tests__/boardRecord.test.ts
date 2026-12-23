import { beforeEach, describe, expect, it } from 'vitest'
import { fabric } from 'fabric'
import { setupCanvasContext } from '@/tests/canvasContext'
import { isSameBoard, readBoard, recordBoard, sizeOfRecords } from '../canvas/boardRecord'
import { attachImages, keepOnlyImages } from '../canvas/imageRefs'

const PHOTO = `data:image/png;base64,${'A'.repeat(5000)}`

let canvas: fabric.Canvas

const add = (id: string, left = 0) => {
  const rect = new fabric.Rect({ left, top: 0, width: 10, height: 10 })
  rect.data = { id }
  canvas.add(rect)
  return rect
}
// jsdom は画像を読み込めないため、書き出しだけを決めておく
const addPhoto = (id: string, src: string) => {
  const image = new fabric.Image(null as unknown as HTMLImageElement, { left: 0, top: 0 })
  image.data = { id }
  image.getSrc = () => src
  canvas.add(image)
  return image
}
const sourcesOf = (keys: string[]) =>
  attachImages({ objects: keys.map((src) => ({ type: 'image', src })) }).objects.map((o) => o.src)

setupCanvasContext()
beforeEach(() => {
  canvas = new fabric.Canvas(null, { renderOnAddRemove: false })
  keepOnlyImages([])
})

describe('ボードの控え', () => {
  it('要素ごとに分けて控え、同じ内容に読み戻せる', () => {
    add('a')
    add('b', 100)
    const record = recordBoard(canvas)
    expect(record.objects).toHaveLength(2)
    expect(readBoard(record).objects.map((o) => [o.data?.id, o.left])).toEqual([
      ['a', 0],
      ['b', 100],
    ])
  })

  it('変えていない要素は前の控えと使い回し、変えた要素の分だけを数える', () => {
    const a = add('a')
    add('b', 100)
    const first = recordBoard(canvas)
    expect(first.addedSize).toBe(first.size)
    a.set({ left: 5 })
    const second = recordBoard(canvas, first)
    expect(second.size).toBeGreaterThan(second.objects[1].length)
    expect(second.addedSize).toBe(second.settings.length + second.objects[0].length)
    expect(sizeOfRecords([first, second])).toBe(first.size + second.addedSize)
    // 古い控えを捨てた後は、残った控えの全体を数える
    expect(sizeOfRecords([second])).toBe(second.size)
  })

  it('重なり順だけを変えたときは、要素を控え直さない', () => {
    const a = add('a')
    add('b', 100)
    const first = recordBoard(canvas)
    canvas.bringToFront(a)
    const second = recordBoard(canvas, first)
    expect(second.addedSize).toBe(second.settings.length)
    expect(isSameBoard(first, second)).toBe(false)
  })

  it('何も変えていなければ、同じ控えとみなす', () => {
    add('a')
    const first = recordBoard(canvas)
    expect(isSameBoard(first, recordBoard(canvas, first))).toBe(true)
  })

  it('背景だけを変えたときも、違う控えとみなす', () => {
    add('a')
    const first = recordBoard(canvas)
    canvas.backgroundColor = '#123456'
    expect(isSameBoard(first, recordBoard(canvas, first))).toBe(false)
  })
})

describe('控えの中の画像', () => {
  it('本体は控えの外に1つだけ持ち、読み戻すと元に戻る', () => {
    addPhoto('a', PHOTO)
    addPhoto('b', PHOTO)
    const record = recordBoard(canvas)
    expect(record.imageKeys).toHaveLength(1)
    expect(record.size).toBeLessThan(PHOTO.length)
    expect(readBoard(record).objects.map((o) => o.src)).toEqual([PHOTO, PHOTO])
  })

  it('どの控えからも使われなくなった画像は、メモリに残さない', () => {
    const other = `${PHOTO}B`
    addPhoto('a', PHOTO)
    const { imageKeys: old } = recordBoard(canvas)
    canvas.clear()
    addPhoto('b', other)
    const { imageKeys: kept } = recordBoard(canvas)
    keepOnlyImages(kept)
    expect(sourcesOf(kept)).toEqual([other])
    expect(sourcesOf(old)).toEqual(old)
  })

  it('控えを消した後に足した画像が、残っている画像と入れ替わらない', () => {
    addPhoto('a', PHOTO)
    recordBoard(canvas)
    const { imageKeys: kept } = (() => {
      canvas.clear()
      addPhoto('b', `${PHOTO}B`)
      return recordBoard(canvas)
    })()
    keepOnlyImages(kept)
    addPhoto('c', `${PHOTO}C`)
    expect(readBoard(recordBoard(canvas)).objects.map((o) => o.src)).toEqual([
      `${PHOTO}B`,
      `${PHOTO}C`,
    ])
  })
})
