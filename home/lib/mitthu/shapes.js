// Mitthu's shapes, grown and packed by tools/bake-mitthu.mjs, turned back into the lists of numbers his meshes are made of.
// A note beside each list in the file says how it is kept:
//   { low, size, steps }   every column as steps between its lowest and its highest number.
//                          seed: one more column, kept exactly because a shader makes random numbers from it, goes back in at that place
//   { unit: steps }        a direction, folded into two numbers
//   'exact', 'index'       as they are
//   'outward'              not in the file: the direction from the middle of the form to each root
// A coat whose skin lies straight out along its grid has `reach`, how far out, in place of `position`.
import { shapes, unfold } from '../packed.js';
import { breath } from '../breath.js';
import { gridDirections } from './math.js';

function spread(kept, { low, size, steps }) {
  const wide = low.length, out = new Float32Array(kept.length), step = size.map((s) => s / steps);
  for (let i = 0; i < kept.length; i += wide) for (let k = 0; k < wide; k++) out[i + k] = low[k] + kept[i + k] * step[k];
  return out;
}

// the list with one more column, put in at `at`
function withColumn(rest, column, at) {
  const wide = rest.length / column.length + 1, out = new Float32Array(column.length * wide);
  for (let i = 0, from = 0; i < column.length; i++) for (let k = 0; k < wide; k++) out[i * wide + k] = k === at ? column[i] : rest[from++];
  return out;
}

function outward(roots) {
  const out = new Float32Array(roots.length);
  for (let i = 0; i < roots.length; i += 3) {
    const far = Math.hypot(roots[i], roots[i + 1], roots[i + 2]) || 1;
    out[i] = roots[i] / far; out[i + 1] = roots[i + 1] / far; out[i + 2] = roots[i + 2] / far;
  }
  return out;
}

// the grid a coat is layered over: which way each corner lies from the middle and, where the file says how far, its place
function skin({ detail, reach }) {
  const ways = gridDirections(detail), aDir = new Float32Array(ways.length * 3), position = reach && new Float32Array(ways.length * 3);
  ways.forEach((way, i) => { aDir.set(way, i * 3); if (reach) for (let k = 0; k < 3; k++) position[i * 3 + k] = way[k] * reach[i]; });
  return reach ? { aDir, position } : { aDir };
}

function list(kept, code, shape) {
  if (code === 'exact' || code === 'index') return kept.slice(); // a copy, so that the file itself can be forgotten
  if (code === 'outward') return outward(shape.aRoot);
  return code.unit ? unfold(kept, new Float32Array((kept.length / 2) * 3), code.unit) : spread(kept, code);
}

async function opened(file, name, { kind, lists, ...notes }) {
  const shape = { ...notes };
  for (const [key, code] of Object.entries(lists)) {
    const made = list(file[`${name}.${key}`], code, shape);
    shape[key] = code.seed === undefined ? made : withColumn(made, file[`${name}.${key}.seed`], code.seed);
    await breath();
  }
  if (kind === 'coat') { Object.assign(shape, skin(shape)); await breath(); }
  return shape;
}

// Every shape of the bird by its name (see KINDS in tools/bake-mitthu.mjs), and crown: where his crest grows from
export async function readBird() {
  const file = await shapes('mitthu'), bird = { crown: file.crown };
  for (const [name, notes] of Object.entries(file.shapes)) bird[name] = await opened(file, name, notes);
  return bird;
}
