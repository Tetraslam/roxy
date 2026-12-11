// roxy monograph library.
//
// One source, two targets:
//   - html  (roxy studio): semantic markup that the studio styles and hydrates.
//           folds, widgets and margin notes become live elements.
//   - paged (`typst compile notes.typ`): a printable monograph.
//
// Environments: definition, theorem, lemma, proposition, corollary, example,
//               remark, problem, proof
// Folds:        hint(n, title: ..)[..], derivation(n, title: ..)[..]
// Figures:      widget("name.json" | "name.html", wide: false)
// Marginalia:   note[..]

#let _theme = sys.inputs.at("theme", default: "light")
#let _reveal = sys.inputs.at("reveal", default: "").split(",").filter(x => x != "")

#let palette = if _theme == "dark" {
  (
    bg: rgb("#1c2320"),
    sunk: rgb("#161c19"),
    ink: rgb("#e8eae3"),
    muted: rgb("#a8b0a8"),
    faint: rgb("#727b74"),
    rule: rgb("#323b36"),
    accent: rgb("#f0d264"),
    mark: rgb("#f0d264").transparentize(82%),
  )
} else {
  (
    bg: rgb("#fcfcfa"),
    sunk: rgb("#f3f4f1"),
    ink: rgb("#16181a"),
    muted: rgb("#555a5e"),
    faint: rgb("#8b9094"),
    rule: rgb("#dcdeda"),
    accent: rgb("#16181a"),
    mark: rgb("#ffe45c"),
  )
}

#let _serif = ("STIX Two Text", "Source Serif 4", "Libertinus Serif", "New Computer Modern")
#let _sans = ("Inter", "Inter Variable", "DejaVu Sans")
#let _mono = ("Commit Mono", "CommitMono", "DejaVu Sans Mono")

#let _el(tag, class: none, attrs: (:), body) = {
  let a = attrs
  if class != none { a.insert("class", class) }
  html.elem(tag, attrs: a, body)
}

#let roxy-doc(title: "", subtitle: "", track: "", body) = context {
  if target() == "html" {
    set math.equation(numbering: "(1)")
    show math.equation.where(block: true): it => _el("div", class: "rx-eq")[
      #it
      #if it.numbering != none {
        _el("span", class: "rx-eqno", counter(math.equation).display(it.numbering))
      }
    ]
    _el("header", class: "rx-head")[
      #if track != "" { _el("p", class: "rx-track", track) }
      #if title != "" { _el("h1", title) }
      #if subtitle != "" { _el("p", class: "rx-subtitle", subtitle) }
    ]
    body
  } else {
    set page(width: 620pt, height: auto, margin: (x: 56pt, y: 48pt), fill: palette.bg)
    set text(font: _serif, size: 11pt, fill: palette.ink)
    set par(leading: 0.7em, spacing: 1.05em, justify: false)
    set math.equation(numbering: "(1)")
    show raw: set text(font: _mono, size: 9pt)
    show raw.where(block: true): block.with(fill: palette.sunk, inset: 9pt, width: 100%)
    show heading.where(level: 1): it => {
      v(1.5em, weak: true)
      text(size: 14pt, weight: "bold", it.body)
      v(0.7em, weak: true)
    }
    show heading.where(level: 2): it => {
      v(1.1em, weak: true)
      text(size: 11.5pt, weight: "bold", style: "italic", it.body)
      v(0.5em, weak: true)
    }
    if track != "" {
      text(font: _sans, size: 8pt, fill: palette.faint, track)
      v(0.6em, weak: true)
    }
    if title != "" {
      text(size: 23pt, weight: "bold", title)
      v(0.5em, weak: true)
    }
    if subtitle != "" {
      text(size: 11.5pt, style: "italic", fill: palette.muted, subtitle)
    }
    v(1.6em, weak: true)
    body
  }
}

// Run-in heads, the way a printed text sets them. No boxes.
#let _env(kind, label, title, italic: false, body) = context {
  if target() == "html" {
    _el("section", class: "rx-env", attrs: ("data-kind": kind))[
      #_el("p", class: "rx-env-head")[#_el("span", class: "rx-kind", label)#if title != "" {
          _el("span", class: "rx-title", title)
        }]
      #body
    ]
  } else {
    let head = if kind == "problem" {
      highlight(fill: palette.mark, extent: 1.5pt, text(weight: "bold", label))
    } else {
      text(weight: "bold", label)
    }
    block(width: 100%, above: 1.3em, below: 1.3em)[
      #head#if title != "" [ #text(fill: palette.muted)[(#title)]]#h(0.5em)
      #if italic { emph(body) } else { body }
    ]
  }
}

#let definition(title: "", body) = _env("definition", "Definition", title, body)
#let theorem(title: "", body) = _env("theorem", "Theorem", title, italic: true, body)
#let lemma(title: "", body) = _env("lemma", "Lemma", title, italic: true, body)
#let proposition(title: "", body) = _env("proposition", "Proposition", title, italic: true, body)
#let corollary(title: "", body) = _env("corollary", "Corollary", title, italic: true, body)
#let example(title: "", body) = _env("example", "Example", title, body)
#let remark(title: "", body) = _env("remark", "Remark", title, body)
#let problem(title: "", body) = _env("problem", "Problem", title, body)
#let proof(title: "", body) = _env("proof", "Proof", title)[#body #h(1fr) $square$]

// Folds stay closed until you open them. In the studio that is a click or a key;
// on paper, pass `--input reveal=1,2`.
#let _fold(kind, label, idx, title, body) = context {
  if target() == "html" {
    _el(
      "roxy-fold",
      attrs: ("data-kind": kind, "data-idx": str(idx), "data-title": title),
      body,
    )
  } else {
    let head = text(font: _sans, size: 8.5pt, fill: palette.muted)[#label #str(idx)#if title != "" [ · #title]]
    if _reveal.contains(str(idx)) {
      block(
        width: 100%,
        above: 1em,
        below: 1em,
        inset: (left: 12pt),
        stroke: (left: 0.6pt + palette.rule),
      )[#head #v(0.4em, weak: true) #body]
    } else {
      block(above: 1em, below: 1em)[#head #text(font: _sans, size: 8.5pt, fill: palette.faint)[ · folded]]
    }
  }
}

#let hint(idx, title: "", body) = _fold("hint", "Hint", idx, title, body)
#let derivation(idx, title: "", body) = _fold("derivation", "Derivation", idx, title, body)

// An interactive figure from this unit's widgets/ folder, placed in the text.
#let widget(name, wide: false) = context {
  if target() == "html" {
    _el("roxy-widget", attrs: ("data-name": name, "data-wide": if wide { "1" } else { "0" }), [])
  } else {
    block(above: 1em, below: 1em)[
      #text(font: _sans, size: 8.5pt, fill: palette.faint)[interactive figure · widgets/#name · open in roxy]
    ]
  }
}

// A margin note in the studio, a footnote on paper.
#let note(body) = context {
  if target() == "html" {
    _el("span", class: "rx-note", attrs: (role: "note"), body)
  } else {
    footnote(body)
  }
}
