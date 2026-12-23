import type { MetadataRoute } from 'next'
import { APP_LABELS } from '@/lib/editor/labels'
import { LIGHT_CANVAS_BG } from '@/lib/slices/themeSlice'

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_LABELS.name,
    short_name: APP_LABELS.shortName,
    description: APP_LABELS.description,
    start_url: '/',
    display: 'standalone',
    background_color: LIGHT_CANVAS_BG,
    theme_color: LIGHT_CANVAS_BG,
    orientation: 'any',
    icons: [
      {
        src: '/icon.svg',
        sizes: 'any',
        type: 'image/svg+xml',
      },
      {
        src: '/apple-icon',
        sizes: '180x180',
        type: 'image/png',
      },
    ],
  }
}
