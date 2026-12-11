import { StreamLanguage, type StreamParser } from "@codemirror/language"

type State = { math: boolean; blockComment: boolean; raw: boolean }

// Enough Typst to read by: headings, markup emphasis, maths, code calls,
// strings, labels and comments. It highlights; it does not parse.
const parser: StreamParser<State> = {
  name: "typst",
  startState: () => ({ math: false, blockComment: false, raw: false }),
  token(stream, state) {
    if (state.blockComment) {
      if (stream.match(/^.*?\*\//)) state.blockComment = false
      else stream.skipToEnd()
      return "comment"
    }
    if (state.raw) {
      if (stream.match(/^.*?```/)) state.raw = false
      else stream.skipToEnd()
      return "monospace"
    }
    if (stream.match("//")) {
      stream.skipToEnd()
      return "comment"
    }
    if (stream.match("/*")) {
      state.blockComment = true
      return "comment"
    }
    if (state.math) {
      if (stream.eat("$")) {
        state.math = false
        return "processingInstruction"
      }
      if (stream.match(/^"(?:[^"\\]|\\.)*"/)) return "string"
      if (stream.match(/^\\./)) return "escape"
      if (stream.match(/^[a-zA-Z][a-zA-Z.]+/)) return "atom"
      if (stream.match(/^[0-9]+(?:\.[0-9]+)?/)) return "number"
      stream.next()
      return "content"
    }
    if (stream.sol() && stream.match(/^\s*=+\s.*/)) return "heading"
    if (stream.match("```")) {
      state.raw = true
      return "monospace"
    }
    if (stream.match(/^`[^`]*`/)) return "monospace"
    if (stream.eat("$")) {
      state.math = true
      return "processingInstruction"
    }
    if (stream.match(/^#[a-zA-Z_][\w-]*/)) return "keyword"
    if (stream.match(/^"(?:[^"\\]|\\.)*"/)) return "string"
    if (stream.match(/^\*[^*\n]+\*/)) return "strong"
    if (stream.match(/^_[^_\n]+_/)) return "emphasis"
    if (stream.match(/^<[\w:.-]+>/) || stream.match(/^@[\w:.-]+/)) return "labelName"
    if (stream.match(/^[a-zA-Z_][\w-]*(?=:)/)) return "propertyName"
    if (stream.match(/^\\./)) return "escape"
    stream.next()
    return null
  },
  languageData: { commentTokens: { line: "//" } },
}

export const typst = () => StreamLanguage.define(parser)
