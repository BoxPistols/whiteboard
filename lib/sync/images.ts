import { hashText } from './hash'

// 写真は大きく、ほとんど変わらない。ページの中から抜き出して別のファイルに置き、
// 1か所直すたびに写真まで送り直さないようにする

// これより短いものは、抜き出しても通信が増えるだけになる
const MIN_LENGTH = 4096
const EMBEDDED = /data:image\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/g
const REFERENCE = /twb-image:(image-[0-9a-f]{64}\.txt)/g

export interface PackedText {
  text: string
  // ファイル名ごとの写真
  images: Map<string, string>
}

export const packImages = async (source: string): Promise<PackedText> => {
  const found = new Set(source.match(EMBEDDED)?.filter((url) => url.length >= MIN_LENGTH))
  const names = new Map<string, string>()
  for (const url of found) names.set(url, `image-${await hashText(url)}.txt`)
  return {
    text: source.replace(EMBEDDED, (url) => {
      const name = names.get(url)
      return name ? `twb-image:${name}` : url
    }),
    images: new Map([...names].map(([url, name]) => [name, url])),
  }
}

// 文字として書かれた同じ形のものは、images に無いため、そのまま残る
export const unpackImages = (text: string, images: ReadonlyMap<string, string>): string =>
  text.replace(REFERENCE, (reference, name: string) => images.get(name) ?? reference)
