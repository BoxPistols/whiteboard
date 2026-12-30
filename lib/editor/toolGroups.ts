import type { Tool } from '@/types'

// 1つのボタンにまとめて出すツール。並びは、ボタンを押して出る小窓での順
export const TOOL_GROUPS = {
  shapes: ['rectangle', 'circle', 'diamond', 'triangle', 'mosaic'],
  lines: ['arrow', 'line'],
} as const satisfies Record<string, readonly Tool[]>

export type ToolGroupId = keyof typeof TOOL_GROUPS

export const FIRST_TOOLS: Record<ToolGroupId, Tool> = {
  shapes: TOOL_GROUPS.shapes[0],
  lines: TOOL_GROUPS.lines[0],
}

// まとめたツールなら、最後に使ったものとして覚え直す
export const rememberTool = (
  last: Record<ToolGroupId, Tool>,
  tool: Tool
): Record<ToolGroupId, Tool> => {
  const id = (Object.keys(TOOL_GROUPS) as ToolGroupId[]).find((group) =>
    (TOOL_GROUPS[group] as readonly Tool[]).includes(tool)
  )
  return id && last[id] !== tool ? { ...last, [id]: tool } : last
}
