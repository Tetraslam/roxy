# brief

## the product
roxy is my study. one person (me) reads monographs, works problems, runs verification labs, reads papers and pokes at widgets in it all day, with opencode as the collaborator in the next window. the one thing i come to do is read and work a unit until its checks pass and i actually believe it.

## the feeling
quiet, exact, mine. it's a textbook i'm allowed to write in and a blackboard i'm allowed to fill, so nothing in it should talk louder than the mathematics.

## direction
**lecture hall**: a blend of tufte data-ink and a style that isn't in tetrastack's list. light theme is the printed page (cool white paper, black ink, a highlighter). dark theme is the blackboard (green-black slate, chalk). the two themes are two real objects from the same room, so neither is an inversion of the other.

it fits because the product is a monograph with instruments in it. tufte's layout (one text column, a margin that carries notes and position, figures that sit in the flow and can run wide) is the honest shape for that. the page/board pair gives it an identity that belongs to studying maths specifically.

it is not an attractor: warm paper is ruled out (no cream, no ember, no dither), and the dark theme is slate and chalk, not graphite and indigo.

references and the principle taken from each:
- tufte css: text column plus a working margin. figures and notes stay next to what they explain.
- distill (momentum): an interactive figure is a paragraph of the article, with its controls beside the thing they change. no card, no tab.
- gwern.net: semantic zoom. depth opens in place (folds, notes) and the page never sends you away.

## primary sources
looked at before writing the identity (screenshots in the session scratchpad):
- [tufte css](https://edwardtufte.github.io/tufte-css/): 55% column, sidenotes in the right margin at smaller size, near-white ground, links in ink with an underline. take the proportions and the margin.
- [distill, why momentum really works](https://distill.pub/2017/momentum/): display maths centred in the column, generous leading, figures break the column width. take inline figures.
- [gwern.net/design](https://gwern.net/design): outline with section numbers in a quieter weight, metadata line under the title. take the numbered outline; leave the boxes.
- [red blob games, hexagonal grids](https://www.redblobgames.com/grids/hexagons/): section list in the right margin, diagrams and prose as one thing. take "controls beside the thing".
- [jessica wynne, chalkboards](https://www.jessicawynne.com/chalkboards): real boards are grey-green slate, chalk is soft off-white and never pure, colour chalk (yellow, blue, pink) is used sparingly to mark the object under discussion. take the slate ground, off-white ink, and yellow as the marking colour.
- springer gtm / dummit and foote in print: theorem heads run in to the text in bold, statements in italic, proofs end in a tombstone, equation numbers at the right edge. take run-in heads instead of boxed callouts.

## identity
- palette (page): paper `#fcfcfa`, sunk `#f3f4f1`, rule `#dcdeda`, ink `#16181a`, ink-2 `#555a5e`, ink-3 `#8b9094`. accent is highlighter yellow `#ffe45c`, used as a fill behind ink.
- palette (board): slate `#1c2320`, sunk `#161c19`, rule `#323b36`, chalk `#e8eae3`, chalk-2 `#a8b0a8`, chalk-3 `#727b74`. accent is yellow chalk `#f0d264`, used as ink.
- where the accent has to be a line or small text (a curve, a draggable handle, a keyword), the page uses the highlighter's ochre `#8f6a00` and the board uses the same yellow chalk.
- the accent means one thing: yours. the problem you have to work, the place you are, the thing you selected. it never decorates.
- data colours: blue (`#1f5fa8` / `#8fc1e8`) is the second series and a small nod to roxy migurdia. red (`#b3372f` / `#f09a8c`) only means a failing check or an error. green (`#2c7a4b` / `#9bd49f`) only means a passing check.
- type: stix two text for reading and stix two math for mathml, so prose italics and maths are one design. inter for ui, commit mono for code and numbers. no display face.
- shape: no cards, no boxes, no shadows, radius 2px at most. structure comes from the column, whitespace and hairline rules. dense in the apparatus (lab, frontier), calm in the text.
- texture and shaders: none. the mathematics is the texture.
- motion: `--ease-out` cubic-bezier(.2,.8,.2,1). 140ms for hover and marks, 220ms for folds and panes. things open from their measured size; nothing bounces. reduced motion snaps.
- voice: discord (tetrastack `voices/discord.md`), in its serious register. lowercase, first person where a person is speaking, exact, no cheerleading. roxy never congratulates.

## hierarchy
- unit: the document first. second, where i am in it (outline in the left margin) and whether the checks pass (one quiet line in the top bar). everything else (source, lab, papers, widget source) is a companion pane that opens beside the text on a key and closes on escape.
- frontier: the unit i was last in first, then the contents of each track in order with a mastery mark and prerequisite rails. counts and tags recede to the right edge.
- lab: checks first (name, pass or fail, detail), then the code, then raw output.
- hints and derivations: the label and title show, the body stays folded until i open it. opening is one key or click, in place, and nothing else moves.

## not parc
closest existing project in look is parc (warm paper). this differs:
1. cool white paper and green-black slate, with no warm off-white steps and no ember.
2. no dither field, no shader, no texture anywhere.
3. no cards or surfaces stepped apart: one ground, a text column and a margin, with hairlines only where two panes meet.
