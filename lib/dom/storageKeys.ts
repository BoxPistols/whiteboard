// 画面を描く前のスクリプト（lib/slices/pageTheme.ts）も読むキー。スクリプトはサーバーの側で作るため、
// fabric を読み込むファイルには置けない

// 以前の版が、開いただけで LEGACY_MARK を書く。この版で初めて使う人には、見分けられるよう別の値を書く
export const MIGRATED_KEY = 'twb-migrated'
export const LEGACY_MARK = '1'
export const CURRENT_MARK = '2'

// 見ていた場所の控え。この版は、ページを開くたびに書く
export const VIEWS_STORAGE_KEY = 'twb-views'
