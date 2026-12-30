// The racing wheel: a replica of the RB18 to RB21 family's, built in plain three.js from measurements off photographs, no
// model files. It is made in the layers the real one comes apart in, so explode() can take it to pieces along its axis.
// buildWheel() returns the scene graph and the few verbs the stage needs; materials and animation state stay inside.
import { Group, MathUtils, Mesh, MeshStandardMaterial, PlaneGeometry, Texture, Vector3 } from 'three';
import { DIVE_CODE, WHEEL_BUTTONS } from '../buttons.js';
import { buildBoard } from './board.js';
import { buildButtons, buildDrums, buildRotaries, buildScrews, inkMaterial } from './controls.js';
import { buildDash, SCREEN_Z } from './dash.js';
import { STEER_COLOUR } from './display.js';
import { buildFrame, buildInsert } from './frame.js';
import { buildGrip } from './grips.js';
import { DISPLAY, MM, PICK_RADIUS, PLATE_Z, PRINT, ROTARIES } from './layout.js';
import { createLettering, insertTexture } from './marks.js';
import { createMaterials } from './materials.js';
import { buildHub, buildPaddles, buildShell } from './rear.js';
const disposeGraph = (root) => root.traverse((o) => {
    if (!(o instanceof Mesh))
        return;
    o.geometry.dispose();
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
        for (const v of Object.values(m))
            if (v instanceof Texture)
                v.dispose();
        m.dispose();
    }
});
export const buildWheel = (anisotropy) => {
    const root = new Group();
    const wheel = new Group();
    root.add(wheel);
    const m = createMaterials(anisotropy);
    const letters = createLettering(anisotropy);
    const ink = inkMaterial(letters);
    const buttons = buildButtons(m, letters, ink);
    const rotaries = buildRotaries(m, letters, ink);
    const dash = buildDash(m, anisotropy);
    const insert = buildInsert(m);
    const print = new Mesh(new PlaneGeometry(PRINT.w * MM, PRINT.h * MM), new MeshStandardMaterial({ map: insertTexture(anisotropy), transparent: true, roughness: 0.6, metalness: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    print.position.set(0, PRINT.y * MM, (PLATE_Z + 0.06) * MM);
    print.renderOrder = 1;
    insert.add(print, buildScrews(m));
    const board = buildBoard(m);
    const frame = buildFrame(m);
    const shell = buildShell(m);
    const paddles = buildPaddles(m);
    const hub = buildHub(m);
    const layers = [
        { group: buttons.group, to: [0, 0, 232], from: 0, until: 0.62 },
        { group: rotaries.group, to: [0, 0, 186], from: 0.06, until: 0.68 },
        { group: dash.group, to: [0, 0, 150], from: 0.12, until: 0.74 },
        { group: insert, to: [0, 0, 104], from: 0.18, until: 0.8 },
        { group: board, to: [0, 0, 62], from: 0.24, until: 0.86 },
        { group: frame, to: [0, 0, 18], from: 0.24, until: 0.86 },
        { group: shell, to: [0, 0, -42], from: 0.2, until: 0.9 },
        { group: paddles, to: [0, 0, -88], from: 0.14, until: 0.94 },
        { group: hub, to: [0, 0, -136], from: 0.08, until: 1 },
    ];
    const grips = [-1, 1].map((side) => {
        const grip = buildGrip(m, side);
        const { drums, labels } = buildDrums(m, letters, ink, side);
        grip.add(labels);
        layers.push({ group: grip, to: [side * 74, 0, -22], from: 0.28, until: 0.9 }, { group: drums, to: [side * 74, 0, 36], from: 0.12, until: 0.9 });
        wheel.add(grip, drums);
        return grip;
    });
    wheel.add(buttons.group, rotaries.group, dash.group, insert, board, frame, shell, paddles, hub);
    // inside the assembled wheel nothing sees the board, so it costs no draw until the layers part
    board.visible = false;
    const CALLOUTS = {
        buttons: [buttons.group, -115, 84, 7],
        rotaries: [rotaries.group, 51, -61, 18],
        screen: [dash.group, 0, 108, 10],
        insert: [insert, 100, 90, 2],
        board: [board, 0, 100, -4],
        frame: [frame, 72, 98, 0],
        grips: [grips[1], 142, -90, 6],
        shell: [shell, 0, 112, -44],
        paddles: [paddles, 97, -84, -59],
        hub: [hub, 0, -22, -120],
    };
    let lit = null;
    let lamps = null; // start lights on the screen; they own it until the next light()
    let steering = null; // whole degrees on the screen while the visitor steers
    const showLit = () => {
        const def = lit ? WHEEL_BUTTONS.find((b) => b.code === lit) : undefined;
        dash.show(def ? { kind: 'button', button: def } : { kind: 'rest' }, def?.color ?? null);
        dash.sweep(lit === DIVE_CODE ? 1 : 0);
    };
    showLit();
    const near = new Vector3();
    const side = new Vector3();
    const reach = new Vector3(PICK_RADIUS * MM, 0, 0);
    const toPx = (v, camera, w, h) => {
        v.project(camera);
        return [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h];
    };
    return {
        root,
        setPose(x, y, z) {
            wheel.rotation.set(x, y, z, 'YXZ');
        },
        light(code) {
            if (code === lit && lamps === null && steering === null)
                return;
            lit = code;
            lamps = null;
            steering = null;
            buttons.light(code);
            showLit();
        },
        press: buttons.press,
        clickKnob: rotaries.click,
        rev: dash.rev,
        sweep: dash.sweep,
        steer(deg) {
            if (deg === null) {
                if (steering === null)
                    return;
                steering = null;
                showLit();
                return;
            }
            const whole = Math.round(deg);
            if (whole === steering)
                return;
            steering = whole;
            lamps = null;
            dash.show({ kind: 'steer', deg: whole }, STEER_COLOUR);
        },
        startLights(n, span) {
            if (n === lamps)
                return;
            lamps = n;
            steering = null;
            dash.show({ kind: 'lights', lit: n, span }, null);
        },
        pick(camera, px, py, w, h) {
            wheel.updateWorldMatrix(true, true);
            let best = null;
            let bestD = Infinity;
            for (const b of WHEEL_BUTTONS) {
                const [cx, cy] = toPx(buttons.capAt(b.code, near), camera, w, h);
                const [sx, sy] = toPx(buttons.capAt(b.code, side).add(reach), camera, w, h);
                const d = Math.hypot(px - cx, py - cy);
                if (d <= Math.hypot(sx - cx, sy - cy) && d < bestD) {
                    best = b.code;
                    bestD = d;
                }
            }
            return best;
        },
        pickKnob(camera, px, py, w, h) {
            wheel.updateWorldMatrix(true, true);
            for (const r of ROTARIES) {
                rotaries.group.localToWorld(near.set(r.x * MM, r.y * MM, 14 * MM));
                side.copy(near);
                side.x += r.base * MM;
                const [cx, cy] = toPx(near, camera, w, h);
                const [sx, sy] = toPx(side, camera, w, h);
                if (Math.hypot(px - cx, py - cy) <= Math.hypot(sx - cx, sy - cy))
                    return r.label;
            }
            return null;
        },
        explode(t) {
            board.visible = t > 0.001;
            for (const { group, to, from, until } of layers) {
                const k = MathUtils.smootherstep(t, from, until);
                group.position.set(to[0] * k * MM, to[1] * k * MM, to[2] * k * MM);
            }
        },
        partAt(part, out) {
            const [group, x, y, z] = CALLOUTS[part];
            group.updateWorldMatrix(true, false);
            return group.localToWorld(out.set(x * MM, y * MM, z * MM));
        },
        screenCentre(out) {
            wheel.updateWorldMatrix(true, false);
            return wheel.localToWorld(out.set(DISPLAY.x * MM, DISPLAY.y * MM, SCREEN_Z * MM));
        },
        update(dt) {
            const k = 1 - Math.exp(-dt * 14);
            const a = buttons.update(k, dt);
            const b = dash.update(k, dt);
            const c = rotaries.update(k);
            return a || b || c;
        },
        dispose() {
            disposeGraph(root);
        },
    };
};
