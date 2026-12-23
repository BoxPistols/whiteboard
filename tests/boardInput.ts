// ボードの文字を書いている間に、fabric が body の直下に置く入力欄の代わり
export const addBoardInput = (): HTMLElement => {
  const input = document.createElement('textarea')
  input.setAttribute('data-fabric-hiddentextarea', '')
  return document.body.appendChild(input)
}
