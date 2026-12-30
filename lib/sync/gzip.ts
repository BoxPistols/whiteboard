// 文字列を縮める・戻す。写真（base64）は約4分の3、ページの中身は約10分の1になる

const pipe = async (body: BodyInit, stream: GenericTransformStream): Promise<ArrayBuffer> =>
  new Response(new Response(body).body?.pipeThrough(stream)).arrayBuffer()

export const compressText = async (text: string): Promise<Uint8Array> =>
  new Uint8Array(await pipe(text, new CompressionStream('gzip')))

export const expandText = async (bytes: Uint8Array<ArrayBuffer>): Promise<string> =>
  new TextDecoder().decode(await pipe(bytes, new DecompressionStream('gzip')))
