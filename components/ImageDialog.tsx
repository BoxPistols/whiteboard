'use client'

import { useEffect, useState } from 'react'
import { CopyIcon } from '@/components/icons'
import Button from '@/components/ui/Button'
import Dialog from '@/components/ui/Dialog'
import NumberInput from '@/components/ui/NumberInput'
import Segmented from '@/components/ui/Segmented'
import { canRunCommand, runCommand } from '@/lib/commands/commands'
import { previewSelection } from '@/lib/editor/exportBoard'
import { EDITOR_LABELS, IMAGE_LABELS, PANEL_LABELS } from '@/lib/editor/labels'
import { MAX_IMAGE_RADIUS } from '@/lib/slices/imageStyleSlice'
import { useCanvasStore } from '@/lib/store'

const SHAPE_OPTIONS = [
  { value: 'plain', label: IMAGE_LABELS.plain },
  { value: 'rounded', label: IMAGE_LABELS.rounded },
] as const

const Preview = () => {
  const canvas = useCanvasStore((s) => s.fabricCanvas)
  const style = useCanvasStore((s) => s.imageStyle)
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    setUrl(canvas && previewSelection(canvas))
  }, [canvas, style])
  return (
    <div className="flex h-64 items-center justify-center rounded-lg bg-hover p-4">
      {/* eslint-disable-next-line @next/next/no-img-element -- その場で作った画像のため、最適化は要らない */}
      {url && <img src={url} alt={IMAGE_LABELS.preview} className="max-h-full max-w-full" />}
    </div>
  )
}

// 選んだ要素を1枚の画像にする。形を選び、コピーするか、ファイルに保存する
export default function ImageDialog() {
  const isShown = useCanvasStore((s) => s.showImageDialog)
  const setIsShown = useCanvasStore((s) => s.setShowImageDialog)
  const { isRounded, radius } = useCanvasStore((s) => s.imageStyle)
  const setStyle = useCanvasStore((s) => s.setImageStyle)
  // 開いている間に、別のタブの変更を読み直すと、選択が外れることがある
  const isEmpty = useCanvasStore((s) => s.showImageDialog && !canRunCommand('copyAsImage'))
  useEffect(() => {
    if (isEmpty) setIsShown(false)
  }, [isEmpty, setIsShown])
  if (!isShown || isEmpty) return null

  const close = () => setIsShown(false)
  const finish = (id: string) => {
    runCommand(id)
    close()
  }
  return (
    <Dialog
      title={IMAGE_LABELS.title}
      className="max-w-lg"
      onClose={close}
      footer={
        <>
          <Button onClick={() => finish('saveAsImage')}>{EDITOR_LABELS.saveAsImage}</Button>
          <Button onClick={() => finish('saveAsJpg')}>{EDITOR_LABELS.saveAsJpg}</Button>
          <Button variant="primary" onClick={() => finish('copyAsImage')}>
            <CopyIcon size={16} />
            {IMAGE_LABELS.copy}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 text-sm">
        <Preview />
        <div className="flex min-h-8 flex-wrap items-center gap-3 touch:min-h-11">
          <Segmented
            label={IMAGE_LABELS.shape}
            options={SHAPE_OPTIONS}
            value={isRounded ? 'rounded' : 'plain'}
            onChange={(shape) => setStyle({ isRounded: shape === 'rounded' })}
          />
          {isRounded && (
            <NumberInput
              label={PANEL_LABELS.cornerRadius}
              value={radius}
              onChange={(next) => setStyle({ radius: next })}
              min={0}
              max={MAX_IMAGE_RADIUS}
              unit="px"
              className="w-24"
            />
          )}
        </div>
        <p className="text-sub">{IMAGE_LABELS.jpgHint}</p>
      </div>
    </Dialog>
  )
}
