import type { StateCreator } from 'zustand'
import { readJson, writeJson } from '../dom/safeStorage'
import { isRecord } from '../editor/rawValue'
import type { CanvasStore } from '../store'

const STORAGE_KEY = 'twb-image-style'
export const MAX_IMAGE_RADIUS = 1000

// 選んだ要素を1枚の画像にするときの、外側の形
export interface ImageStyle {
  isRounded: boolean
  // 角の丸み（ボード上の px）
  radius: number
}

export interface ImageStyleSlice {
  imageStyle: ImageStyle
  setImageStyle: (patch: Partial<ImageStyle>) => void
  loadSavedImageStyle: () => void
  showImageDialog: boolean
  setShowImageDialog: (isShown: boolean) => void
}

const DEFAULT_STYLE: ImageStyle = { isRounded: false, radius: 24 }

export const createImageStyleSlice: StateCreator<CanvasStore, [], [], ImageStyleSlice> = (
  set,
  get
) => ({
  imageStyle: DEFAULT_STYLE,
  setImageStyle: (patch) => {
    const imageStyle = { ...get().imageStyle, ...patch }
    writeJson(STORAGE_KEY, imageStyle)
    set({ imageStyle })
  },
  loadSavedImageStyle: () => {
    const saved = readJson(STORAGE_KEY)
    if (!isRecord(saved)) return
    const { isRounded, radius } = saved
    const isValid = typeof radius === 'number' && radius >= 0 && radius <= MAX_IMAGE_RADIUS
    set({
      imageStyle: {
        isRounded: isRounded === true,
        radius: isValid ? radius : DEFAULT_STYLE.radius,
      },
    })
  },
  showImageDialog: false,
  setShowImageDialog: (showImageDialog) => set({ showImageDialog }),
})
