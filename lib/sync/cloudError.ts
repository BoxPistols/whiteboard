// 同期できない理由。画面に出す（lib/editor/labels.ts の CLOUD_PROBLEM_LABELS）
export type CloudProblem =
  // つながっていない。つながったら続ける
  | 'offline'
  // サインインや、フォルダを使う許可をやり直すまで続けられない
  | 'expired'
  | 'full'
  | 'denied'
  // ブラウザが、サインインの窓を開かせなかった
  | 'blocked'
  // 選んだフォルダが見つからないか、サーバーの準備が済んでいない
  | 'gone'
  // この画面より新しい版のアプリが書いた内容
  | 'newer'
  // 一部のファイルを読めなかった。ほかは同期できている
  | 'partial'
  // 手元のブラウザに保存できていない
  | 'unsaved'
  | 'failed'

export type CloudErrorKind =
  | CloudProblem
  // 読んだ後に、ほかの端末が書き換えた
  | 'changed'
  | 'missing'
  // 操作の途中などのため、少し待ってからやり直す
  | 'postponed'

export class CloudError extends Error {
  constructor(
    readonly kind: CloudErrorKind,
    // 相手が決めた、次に試すまでの時間
    readonly retryAfterMs?: number
  ) {
    super(`Cloud sync: ${kind}`)
    this.name = 'CloudError'
  }
}

export const isCloudError = (error: unknown, kind: CloudErrorKind): error is CloudError =>
  error instanceof CloudError && error.kind === kind

// 画面に出す理由。ほかの種類は、同期の処理の中でやり直すため、ここまで届くのは思わぬ失敗のとき
export const toCloudProblem = ({ kind }: CloudError): CloudProblem =>
  kind === 'changed' || kind === 'missing' || kind === 'postponed' ? 'failed' : kind
