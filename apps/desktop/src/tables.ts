// Agents often answer with a Markdown table, which plain Markdown leaves as
// lines of text. This finds those lines and turns them into table nodes, which
// react-markdown already knows how to show.
type Node = {
  type: string
  value?: string
  children?: Node[]
  align?: (string | null)[]
  position?: { start: { offset?: number }; end: { offset?: number } }
}
type Line = { nodes: Node[]; cells: Node[][] }

const text = (value: string): Node => ({ type: "text", value })
const plain = (nodes: Node[]) =>
  nodes.every((node) => node.type === "text")
    ? nodes.map((node) => node.value).join("")
    : ""

// Whether each | in a piece of text was written as \|, which is only a letter.
function escaped(node: Node, source: string) {
  const { start, end } = node.position ?? {}
  const raw = source.slice(start?.offset ?? 0, end?.offset ?? 0)
  const marks = [...raw.matchAll(/(\\*)\|/g)].map((m) => m[1].length % 2 === 1)
  return marks.length === (node.value!.match(/\|/g)?.length ?? 0) ? marks : []
}

function split(children: Node[], source: string) {
  const lines: Line[] = [{ nodes: [], cells: [[]] }]
  const add = (node: Node) => {
    lines.at(-1)!.nodes.push(node)
    lines.at(-1)!.cells.at(-1)!.push(node)
  }
  for (const node of children) {
    if (node.type === "break") lines.push({ nodes: [], cells: [[]] })
    else if (node.type !== "text") add(node)
    else {
      const marks = escaped(node, source)
      let mark = 0
      node.value!.split("\n").forEach((value, i) => {
        if (i) lines.push({ nodes: [], cells: [[]] })
        const line = lines.at(-1)!
        if (value) line.nodes.push(text(value))
        let part = ""
        for (const letter of value) {
          if (letter !== "|" || marks[mark++]) part += letter
          else {
            if (part) line.cells.at(-1)!.push(text(part))
            line.cells.push([])
            part = ""
          }
        }
        if (part) line.cells.at(-1)!.push(text(part))
      })
    }
  }
  return lines
}

const blank = (cell?: Node[]) =>
  !!cell?.every((node) => node.type === "text" && !node.value!.trim())

// The cells between the outer lines, which are optional.
function row({ cells }: Line) {
  const inner = cells.slice()
  if (inner.length > 1 && blank(inner[0])) inner.shift()
  if (inner.length > 1 && blank(inner.at(-1))) inner.pop()
  return inner
}

function alignment(line?: Line) {
  if (!line || line.cells.length < 2) return
  const cells = row(line).map((cell) => plain(cell).trim())
  if (!cells.every((cell) => /^:?-+:?$/.test(cell))) return
  return cells.map((cell) =>
    cell.endsWith(":")
      ? cell.startsWith(":")
        ? "center"
        : "right"
      : cell.startsWith(":")
        ? "left"
        : null
  )
}

function cell(nodes: Node[] = []): Node {
  const children = nodes.map((node) =>
    node.type === "html" && /^<br\s*\/?>$/i.test(node.value!)
      ? { type: "break" }
      : node.type === "inlineCode"
        ? { ...node, value: node.value!.replaceAll("\\|", "|") }
        : { ...node }
  )
  if (children[0]?.type === "text")
    children[0].value = children[0].value!.trimStart()
  const last = children.at(-1)
  if (last?.type === "text") last.value = last.value!.trimEnd()
  return { type: "tableCell", children }
}

function paragraph(lines: Line[]): Node[] {
  if (!lines.length) return []
  return [
    {
      type: "paragraph",
      children: lines.flatMap(({ nodes }, i) =>
        i ? [text("\n"), ...nodes] : nodes
      ),
    },
  ]
}

function tables(node: Node, source: string): Node[] {
  const lines = split(node.children!, source)
  const at = lines.findIndex(
    (line, i) =>
      line.cells.length > 1 &&
      alignment(lines[i + 1])?.length === row(line).length
  )
  if (at < 0) return [node]
  const align = alignment(lines[at + 1])!
  let end = at + 2
  while (lines[end]?.cells.length > 1) end++
  const rows = [lines[at], ...lines.slice(at + 2, end)].map((line) => {
    const cells = row(line)
    return {
      type: "tableRow",
      children: align.map((_, i) => cell(cells[i])),
    }
  })
  const [rest] = paragraph(lines.slice(end))
  return [
    ...paragraph(lines.slice(0, at)),
    { type: "table", align, children: rows },
    ...(rest ? [rest] : []),
  ]
}

export function remarkTables() {
  return (tree: unknown, file: { value: unknown }) => {
    const source = String(file.value)
    const visit = (node: Node) => {
      node.children = node.children?.flatMap((child) => {
        if (child.type === "paragraph") return tables(child, source)
        visit(child)
        return [child]
      })
    }
    visit(tree as Node)
  }
}
