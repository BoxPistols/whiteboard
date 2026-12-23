// 「ページ 3」のように、まだ使われていない番号を付けた名前
export const nextNumberedName = (base: string, items: { name: string }[]): string => {
  const names = new Set(items.map(({ name }) => name))
  let number = items.length + 1
  while (names.has(`${base} ${number}`)) number += 1
  return `${base} ${number}`
}
