/**
 * vexflow-embellish — grace notes & ornaments for VexFlow from a tiny text syntax.
 *
 * VexFlow can draw grace notes, but wiring up GraceNote + GraceNoteGroup (beaming,
 * accidentals, the VexFlow-4 modifier API) by hand is fiddly. This is a small,
 * dependency-free helper: write embellishments as plain text — `"d5(g) c5(q)"` —
 * and attach them to a StaveNote in one call. VexFlow is passed in, so the library
 * is locked to no particular VexFlow version.
 *
 *   import { attachGraces } from 'vexflow-embellish';
 *   const note = new VF.StaveNote({ keys: ['c/5'], duration: 'q' });
 *   attachGraces(VF, note, 'e4 b4 d5', { beam: true });   // 3 small notes before it
 *
 * The text grammar (one token = `PITCH(DUR)`):
 *   PITCH  scientific pitch, case-insensitive — C4, F#5, Bb3, e4
 *   DUR    w h q 8 16 32 64 (optional trailing dot), R for a rest, or `g` = GRACE.
 * A `g` token is a non-metrical grace note: it ornaments the NEXT non-grace note
 * and contributes no beat value. `groupGraces` splits a token stream into main
 * notes each carrying the graces printed before them.
 *
 * @module vexflow-embellish
 */

const STEP = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
// The metrical durations the grammar allows. The token regex accepts any run of
// w/h/q/digits, so this is what keeps `c5(99)` or `c5(qw)` from becoming a note.
const DURATIONS = new Set(['w', 'h', 'q', '8', '16', '32', '64']);

/**
 * Parse a scientific pitch name into its parts.
 * @param {string} name e.g. "C4", "F#5", "Bb3" (case-insensitive)
 * @returns {{step:string, alter:number, octave:number, midi:number, key:string}|null}
 *   `key` is the VexFlow key string ("f#/5"); null if unparseable.
 */
export function parsePitch(name) {
  const m = /^([A-Ga-g])([#b]?)(-?\d+)$/.exec(String(name).trim());
  if (!m) return null;
  const step = m[1].toLowerCase();
  const alter = m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0;
  const octave = parseInt(m[3], 10);
  const midi = (octave + 1) * 12 + STEP[step] + alter;
  const key = `${step}${m[2]}/${octave}`;
  return { step, alter, octave, midi, key };
}

/**
 * Parse a compact token stream into structured events.
 * @param {string} str e.g. "e4(g) b4(g) d5(g) c5(q) f5(16.)"
 * @returns {Array<{type:'note'|'rest'|'grace', pitches:Array, dur:string, dotted:boolean, raw:string}>}
 *   `pitches` is an array of parsePitch results (a chord = several; a rest = []).
 *   Unparseable tokens are skipped, including a duration outside `w h q 8 16 32 64`
 *   and a grace rest (`R(g)`).
 */
export function parseTokens(str) {
  const out = [];
  for (const raw of String(str || '').trim().split(/\s+/).filter(Boolean)) {
    const m = /^([A-Ga-g][#b]?-?\d+(?:\+[A-Ga-g][#b]?-?\d+)*|[Rr])\(([whq0-9]+|g)(\.?)\)$/.exec(raw);
    if (!m) continue;
    const tag = m[2].toLowerCase();
    const dotted = m[3] === '.';
    if (tag !== 'g' && !DURATIONS.has(tag)) continue;
    if (/^r$/i.test(m[1])) {
      if (tag !== 'g') out.push({ type: 'rest', pitches: [], dur: tag, dotted, raw });
      continue;
    }
    const pitches = m[1].split('+').map(parsePitch).filter(Boolean);
    if (!pitches.length) continue;
    out.push({ type: tag === 'g' ? 'grace' : 'note', pitches, dur: tag, dotted, raw });
  }
  return out;
}

/**
 * Group a token stream so each main note/rest carries the graces printed before it.
 * @param {string|Array} input a compact string or the output of parseTokens.
 * @returns {Array<{note:object, graces:Array<object>}>} one entry per non-grace
 *   event, with its leading graces (trailing graces attach to a final null note).
 */
export function groupGraces(input) {
  const toks = Array.isArray(input) ? input : parseTokens(input);
  const out = [];
  let pending = [];
  for (const t of toks) {
    if (t.type === 'grace') { pending.push(t); continue; }
    out.push({ note: t, graces: pending });
    pending = [];
  }
  if (pending.length) out.push({ note: null, graces: pending });
  return out;
}

/** Normalise a pitch arg (a "C5" name, a "c/5" VexFlow key, or a parsePitch obj). */
function toSpec(p) {
  if (p && typeof p === 'object') return p;
  const s = String(p);
  if (s.includes('/')) {                       // already a VexFlow key
    const mm = /^([a-gA-G])([#b]?)\/(-?\d+)$/.exec(s.trim());
    if (mm) return parsePitch(`${mm[1]}${mm[2]}${mm[3]}`);
    return { key: s, alter: 0 };
  }
  return parsePitch(s);
}

/**
 * Build a VexFlow GraceNoteGroup from a list of pitches.
 * @param {object} VF the VexFlow namespace (e.g. `Vex.Flow` or the `vexflow` module).
 * @param {string|Array} pitches space-separated names ("e4 b4 d5"), an array of
 *   names / VexFlow keys, or parsePitch objects. A single inner array = one chord
 *   grace.
 * @param {object} [opts]
 * @param {boolean} [opts.beam=true]   beam multi-note grace runs.
 * @param {boolean} [opts.slash=false] draw an acciaccatura slash.
 * @param {boolean} [opts.slur=false]  draw a slur into the main note.
 * @param {string}  [opts.duration='16'] note value of each grace.
 * @param {string}  [opts.clef]        clef for correct stem/placement.
 * @param {boolean} [opts.accidentals=true] auto-add #/b from the pitch name.
 * @returns {object} a VexFlow GraceNoteGroup (add it via `note.addModifier(group, 0)`).
 */
export function makeGraceGroup(VF, pitches, opts = {}) {
  const { GraceNote, GraceNoteGroup, Accidental } = VF;
  if (!GraceNote || !GraceNoteGroup) throw new Error('vexflow-embellish: VexFlow GraceNote/GraceNoteGroup not found');
  const beam = opts.beam !== false;
  const slash = !!opts.slash;
  const duration = opts.duration || '16';
  const addAcc = opts.accidentals !== false;

  let list = pitches;
  if (typeof pitches === 'string') list = pitches.trim().split(/\s+/).filter(Boolean);
  if (!Array.isArray(list)) list = [list];

  const notes = list.map((entry) => {
    const chord = (Array.isArray(entry) ? entry : [entry]).map((p) => {
      const spec = toSpec(p);
      if (!spec) throw new Error(`vexflow-embellish: cannot parse grace pitch ${JSON.stringify(p)}`);
      return spec;
    });
    const cfg = { keys: chord.map((c) => c.key), duration, slash };
    if (opts.clef) cfg.clef = opts.clef;
    const gn = new GraceNote(cfg);
    if (addAcc && Accidental) {
      chord.forEach((c, i) => {
        if (c.alter === 1) try { gn.addModifier(new Accidental('#'), i); } catch (_) {}
        else if (c.alter === -1) try { gn.addModifier(new Accidental('b'), i); } catch (_) {}
      });
    }
    return gn;
  });

  const group = new GraceNoteGroup(notes, !!opts.slur);
  if (beam && notes.length > 1 && typeof group.beamNotes === 'function') group.beamNotes();
  return group;
}

/**
 * Convenience: build a grace group and attach it to a StaveNote.
 * @param {object} VF VexFlow namespace.
 * @param {object} staveNote the main note to ornament.
 * @param {string|Array} pitches see {@link makeGraceGroup}.
 * @param {object} [opts] see {@link makeGraceGroup}, plus `index` (modifier slot, default 0).
 * @returns {object} the StaveNote (for chaining).
 */
export function attachGraces(VF, staveNote, pitches, opts = {}) {
  const group = makeGraceGroup(VF, pitches, opts);
  staveNote.addModifier(group, opts.index || 0);
  return staveNote;
}

export default { parsePitch, parseTokens, groupGraces, makeGraceGroup, attachGraces };
