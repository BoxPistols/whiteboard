// 手元（mine）・前にそろえた内容（base）・クラウド（theirs）の3つを合わせる

interface Item {
  id: string
}

// 片方だけが変えていれば、その値。両方が変えていれば、先に送られているクラウドの値
export const pickValue = <T>(mine: T, base: T | undefined, theirs: T): T =>
  theirs === base ? mine : theirs

// main の並びに、other にしか無いものを、other での1つ前のものに続けて入れる
export const weave = (main: string[], other: string[]): string[] => {
  const result = [...main]
  other.forEach((id, i) => {
    if (!result.includes(id)) result.splice(result.indexOf(other[i - 1]) + 1, 0, id)
  })
  return result
}

const isReordered = (mine: string[], base: string[]): boolean => {
  const known = mine.filter((id) => base.includes(id))
  const before = base.filter((id) => mine.includes(id))
  return known.some((id, i) => id !== before[i])
}

// 手元で並べ替えていれば手元の順、そうでなければクラウドの順
const mergeOrder = (mine: string[], base: string[], theirs: string[]): string[] =>
  isReordered(mine, base) ? weave(mine, theirs) : weave(theirs, mine)

interface Lists<M, C> {
  mine: M[]
  base: C[]
  theirs: C[]
}

interface Rules<M, C, R> {
  // 手元で消したもの。覚えの無いものが手元に無いときは、消したのではなく、届いていないものとする
  removedIds: ReadonlySet<string>
  // 前にそろえたときから変わっていないか
  isKept: (item: M, base: C) => boolean
  isKeptInCloud: (item: C, base: C) => boolean
  merge: (mine: M | undefined, base: C | undefined, theirs: C | undefined) => R[]
}

// 片方で消したものは、もう片方が変えていなければ消し、変えていれば残す
export const mergeLists = <M extends Item, C extends Item, R>(
  { mine, base, theirs }: Lists<M, C>,
  { removedIds, isKept, isKeptInCloud, merge }: Rules<M, C, R>
): R[] => {
  const idsOf = (items: Item[]) => items.map(({ id }) => id)
  const find = <T extends Item>(items: T[], id: string) => items.find((item) => item.id === id)
  return mergeOrder(idsOf(mine), idsOf(base), idsOf(theirs)).flatMap((id) => {
    const before = find(base, id)
    const local = find(mine, id)
    const remote = find(theirs, id)
    if (before && local && !remote && isKept(local, before)) return []
    if (before && remote && !local && removedIds.has(id) && isKeptInCloud(remote, before)) return []
    return merge(local, before, remote)
  })
}
