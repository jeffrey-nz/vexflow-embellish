# vexflow-embellish

Grace notes & ornaments for [VexFlow](https://github.com/0xfe/vexflow) from a tiny
text syntax. VexFlow can draw grace notes, but wiring up `GraceNote` +
`GraceNoteGroup` — beaming, accidentals, the VexFlow‑4 modifier API — by hand is
fiddly and easy to get subtly wrong. This is a small, **dependency‑free** helper:
write embellishments as plain text and attach them to a `StaveNote` in one call.

```js
import { attachGraces } from 'vexflow-embellish';

const note = new VF.StaveNote({ keys: ['c/5'], duration: 'q' });
attachGraces(VF, note, 'e4 b4 d5', { beam: true });   // 3 small beamed notes before it
```

VexFlow is **passed in** (`VF`), so this library isn't pinned to any VexFlow
version — use whichever you already have.

## Install

```sh
npm install vexflow-embellish
```

Or drop `src/index.js` into a project and `import` it directly (it's a single,
dependency‑free ES module).

## Why

A grace note is *non‑metrical*: it ornaments the following note and contributes
no beat value. If your app stores music as timed notes or a beat grid, graces
don't fit — they need to be carried as metadata and re‑attached at render time.
This library gives you both halves:

- **a text grammar** for graces (`"d5(g) c5(q)"`) and a parser/grouper, so a
  grace can live in the same flat token stream as everything else;
- **the VexFlow plumbing** (`makeGraceGroup` / `attachGraces`) that turns a list
  of pitches into a correctly beamed, accidental‑bearing `GraceNoteGroup`.

## The text grammar

One token is `PITCH(DUR)`:

| part  | meaning |
|-------|---------|
| PITCH | scientific pitch, case‑insensitive — `C4`, `F#5`, `Bb3`, `e4`. A chord joins pitches with `+`: `c4+e4+g4` |
| DUR   | `w h q 8 16 32 64`, optional trailing dot (`q.`); `R` token for a rest; **`g` = grace note** |

A `g` token ornaments the **next** non‑grace note and adds nothing to the bar's
duration. Several in a row form a grace run:

```
e4(g) g4(g) b4(g) c5(q)     →  a 3‑note grace run into a C5 quarter note
d5(g) c5(8.)                →  a single appoggiatura before a dotted eighth
```

## API

### `attachGraces(VF, staveNote, pitches, opts?) → staveNote`
Build a grace group and attach it to `staveNote`. `pitches` may be a string
(`'e4 b4 d5'`), an array of names/VexFlow keys (`['e/4','b/4']`), or `parsePitch`
objects. Returns the note for chaining.

### `makeGraceGroup(VF, pitches, opts?) → GraceNoteGroup`
Build the group without attaching it (`note.addModifier(group, 0)` yourself).

**Options**

| option | default | meaning |
|--------|---------|---------|
| `beam` | `true`  | beam multi‑note grace runs |
| `slash`| `false` | draw an acciaccatura slash |
| `slur` | `false` | draw a slur into the main note |
| `duration` | `'16'` | note value of each grace |
| `clef` | – | clef name, for correct stem/placement |
| `accidentals` | `true` | auto‑add `#`/`b` from the pitch name |

### `parseTokens(str) → events[]`
Parse a token stream into `{ type:'note'|'rest'|'grace', pitches, dur, dotted, raw }`.

### `groupGraces(strOrTokens) → [{ note, graces }]`
Split a stream so each main note carries the graces printed before it — the shape
you want when feeding a renderer.

### `parsePitch(name) → { step, alter, octave, midi, key }`
`"F#5"` → `{ step:'f', alter:1, octave:5, midi:78, key:'f#/5' }`.

## Full example

```js
import { Renderer, Stave, StaveNote, Voice, Formatter } from 'vexflow';
import * as VF from 'vexflow';
import { groupGraces, attachGraces } from 'vexflow-embellish';

const renderer = new Renderer(el, Renderer.Backends.SVG);
renderer.resize(500, 160);
const ctx = renderer.getContext();
const stave = new Stave(10, 40, 480).addClef('treble').addTimeSignature('3/8');
stave.setContext(ctx).draw();

// "e4(g) b4(g) d5(g) c5(q) f5(16.) e5(32)"
const groups = groupGraces('e4(g) b4(g) d5(g) c5(q) f5(16.) e5(32)');
const notes = groups.map(({ note, graces }) => {
  const sn = new StaveNote({
    keys: note.pitches.map(p => p.key),
    duration: note.dur + (note.dotted ? 'd' : ''),
  });
  if (graces.length) attachGraces(VF, sn, graces.map(g => g.pitches[0].key), { beam: true });
  return sn;
});

const voice = new Voice({ num_beats: 3, beat_value: 8 }).addTickables(notes);
new Formatter().joinVoices([voice]).format([voice], 440);
voice.draw(ctx, stave);
```

See [`example/index.html`](example/index.html) for a runnable browser demo
(loads VexFlow from a CDN — just open it).

## License

MIT © contributors. Extracted from the
[procmusic](https://github.com/jeffrey-nz/procmusic-dashboard) sheet‑music
transcription tool, where it powers ornament rendering.
