// Replace only the top-level blocks that changed. Editing one paragraph leaves
// every other block (and the widgets living in them) exactly where it was.

type Block = HTMLElement & { __src?: string }

const CARET =
  '<svg class="rx-fold-caret" viewBox="0 0 10 10" aria-hidden="true"><path d="M3 1.5 7 5 3 8.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>'

function decorateFold(fold: HTMLElement) {
  const kind = fold.dataset.kind ?? "hint"
  const idx = fold.dataset.idx ?? ""
  const title = fold.dataset.title ?? ""

  const content = document.createElement("div")
  content.append(...fold.childNodes)
  const inner = document.createElement("div")
  inner.className = "rx-fold-inner"
  inner.append(content)
  const body = document.createElement("div")
  body.className = "rx-fold-body"
  body.id = `fold-${idx}`
  body.append(inner)

  const head = document.createElement("button")
  head.type = "button"
  head.className = "rx-fold-head"
  head.setAttribute("aria-controls", body.id)
  head.innerHTML = `${CARET}<span class="rx-fold-kind"></span><span class="rx-fold-title"></span><span class="rx-fold-state"></span>`
  ;(head.children[1] as HTMLElement).textContent = `${kind} ${idx}`
  ;(head.children[2] as HTMLElement).textContent = title

  fold.append(head, body)
}

function decorate(block: HTMLElement) {
  const folds = block.matches("roxy-fold")
    ? [block]
    : Array.from(block.querySelectorAll<HTMLElement>("roxy-fold"))
  for (const f of folds) decorateFold(f)
}

export function morph(root: HTMLElement, html: string) {
  const tpl = document.createElement("template")
  tpl.innerHTML = html
  const next = Array.from(tpl.content.children) as Block[]
  for (const n of next) n.__src = n.outerHTML
  const old = Array.from(root.children) as Block[]

  let head = 0
  while (head < old.length && head < next.length && old[head].__src === next[head].__src) head++
  let tail = 0
  while (
    tail < old.length - head &&
    tail < next.length - head &&
    old[old.length - 1 - tail].__src === next[next.length - 1 - tail].__src
  ) {
    tail++
  }

  const anchor = old[old.length - tail] ?? null
  for (let i = head; i < old.length - tail; i++) old[i].remove()
  for (let i = head; i < next.length - tail; i++) {
    decorate(next[i])
    root.insertBefore(next[i], anchor)
  }
}

/** Reflect which folds are open onto the document. */
export function syncFolds(root: HTMLElement, open: number[]) {
  for (const fold of root.querySelectorAll<HTMLElement>("roxy-fold")) {
    const isOpen = open.includes(Number(fold.dataset.idx))
    fold.toggleAttribute("data-open", isOpen)
    const head = fold.querySelector<HTMLElement>(":scope > .rx-fold-head")
    head?.setAttribute("aria-expanded", String(isOpen))
    const state = head?.querySelector(".rx-fold-state")
    if (state) state.textContent = isOpen ? "fold" : "unfold"
  }
}
