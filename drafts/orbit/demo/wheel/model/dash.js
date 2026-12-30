// The dash: shift lights across the top, the screen under glass and the flag lights beside it.
import { AdditiveBlending, Color, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, Path, PlaneGeometry, } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createDisplay } from './display.js';
import { DISPLAY, FLAG_LIGHTS, MM, SHIFT_LIGHTS, span, spot } from './layout.js';
import { bake, mirrored, rounded, slab } from './shapes.js';
import { glowTexture } from './textures.js';
// unlit, the real lamps read as pale lenses
const FLAG_OFF = new Color('#8d929c');
const LED_OFF = new Color('#8d929c');
const DARK = new Color(0);
/** The screen's surface, mm in front of the wheel's zero plane. */
export const SCREEN_Z = 8.4;
// the bezel's stepped outline, left half: wide where the marshal lights sit, stepping in to the screen's own width
const BEZEL = mirrored([
    [896, 62], [604, 64], [556, 72], [534, 96], [524, 132], [509, 142], [506, 252], [518, 286], [546, 306], [552, 340], [552, 560], [574, 590], [896, 592],
].map(([x, y]) => spot(x, y)));
const BEZEL_Z = 10.4;
export const buildDash = (m, anisotropy) => {
    const group = new Group();
    const { count, y, pitch, r } = SHIFT_LIGHTS;
    const x0 = -((count - 1) * pitch) / 2;
    const frame = rounded(BEZEL, 4);
    const [w2, h2] = [DISPLAY.w / 2, DISPLAY.h / 2];
    const opening = new Path();
    opening.moveTo(-w2, DISPLAY.y - h2);
    opening.lineTo(-w2, DISPLAY.y + h2);
    opening.lineTo(w2, DISPLAY.y + h2);
    opening.lineTo(w2, DISPLAY.y - h2);
    opening.closePath();
    frame.holes.push(opening);
    const bezel = new Mesh(slab(frame, 7.4, 1.6, 5), m.bezel);
    bezel.position.z = BEZEL_Z * MM;
    const still = new Group();
    still.add(bezel);
    // the lamp housings: a bar over the screen and a pill each side
    const bar = new Mesh(new RoundedBoxGeometry(span(590) * MM, span(40) * MM, 1.6 * MM, 4, 0.7 * MM), m.lampHousing);
    bar.position.set(0, y * MM, (BEZEL_Z + 0.1) * MM);
    still.add(bar);
    for (const side of [-1, 1]) {
        const pill = new Mesh(new RoundedBoxGeometry(span(38) * MM, span(116) * MM, 1.6 * MM, 4, 0.7 * MM), m.lampHousing);
        pill.position.set(side * FLAG_LIGHTS.x * MM, FLAG_LIGHTS.ys[1] * MM, (BEZEL_Z + 0.1) * MM);
        still.add(pill);
    }
    const back = new Mesh(new PlaneGeometry((DISPLAY.w + 1) * MM, (DISPLAY.h + 1) * MM).rotateY(Math.PI), m.chip);
    back.position.set(DISPLAY.x * MM, DISPLAY.y * MM, 0.9 * MM);
    still.add(back);
    bake(still);
    const colors = Array.from({ length: count }, (_, i) => new Color(i < 5 ? '#18e05a' : i < 10 ? '#ff2234' : '#3b6bff'));
    const lamp = (radius) => new CylinderGeometry(radius * MM, radius * MM, 1.2 * MM, 24).rotateX(Math.PI / 2);
    const leds = new InstancedMesh(lamp(r), new MeshBasicMaterial({ toneMapped: false }), count);
    const halos = new InstancedMesh(new PlaneGeometry(16 * MM, 16 * MM), new MeshBasicMaterial({ map: glowTexture(), transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false }), count);
    halos.renderOrder = 3;
    const m4 = new Matrix4();
    for (let i = 0; i < count; i++) {
        leds.setMatrixAt(i, m4.makeTranslation((x0 + i * pitch) * MM, y * MM, (BEZEL_Z + 0.6) * MM));
        halos.setMatrixAt(i, m4.makeTranslation((x0 + i * pitch) * MM, y * MM, (BEZEL_Z + 1.8) * MM));
        leds.setColorAt(i, LED_OFF);
        halos.setColorAt(i, DARK);
    }
    const display = createDisplay(anisotropy);
    const screen = new Mesh(new PlaneGeometry(DISPLAY.w * MM, DISPLAY.h * MM), new MeshBasicMaterial({ map: display.texture, toneMapped: false }));
    screen.position.set(DISPLAY.x * MM, DISPLAY.y * MM, SCREEN_Z * MM);
    // black and additive, so only the environment's reflection adds on top of the screen
    const glass = new Mesh(new PlaneGeometry(DISPLAY.w * MM, DISPLAY.h * MM), new MeshPhysicalMaterial({ color: 0x000000, roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, blending: AdditiveBlending, depthWrite: false, envMapIntensity: 0.45 }));
    glass.position.set(DISPLAY.x * MM, DISPLAY.y * MM, (SCREEN_Z + 0.4) * MM);
    // three marshal lights each side of the screen, in the lit button's colour
    const flags = new InstancedMesh(lamp(FLAG_LIGHTS.r), new MeshBasicMaterial({ toneMapped: false }), 6);
    let f = 0;
    for (const side of [-1, 1]) {
        for (const at of FLAG_LIGHTS.ys) {
            flags.setMatrixAt(f, m4.makeTranslation(side * FLAG_LIGHTS.x * MM, at * MM, (BEZEL_Z + 0.6) * MM));
            flags.setColorAt(f++, FLAG_OFF);
        }
    }
    group.add(still, leds, halos, screen, glass, flags);
    const level = new Float32Array(count);
    const tint = new Color();
    let rpm = 0; // 0..1, from the pointer's speed, decays
    let sweep = 0; // 0..1, holds the lights up while START is lit or launching
    const paintFlags = (hex) => {
        const c = hex ? tint.set(hex) : FLAG_OFF;
        for (let i = 0; i < 6; i++)
            flags.setColorAt(i, c);
        if (flags.instanceColor)
            flags.instanceColor.needsUpdate = true;
    };
    return {
        group,
        screen,
        show(state, flagColor) {
            display.draw(state);
            paintFlags(flagColor);
            // up close the glass mirrors the room's ceiling light as a white smear across the start lights
            glass.visible = state.kind !== 'lights';
        },
        rev(amount) {
            rpm = Math.min(1, Math.max(rpm, amount));
        },
        sweep(v) {
            sweep = v;
        },
        update(k, dt) {
            let busy = false;
            const want = Math.max(rpm, sweep);
            for (let i = 0; i < count; i++) {
                const on = want * count > i + 0.15 ? 1 : 0;
                level[i] += (on - level[i]) * k;
                if (Math.abs(on - level[i]) > 0.002)
                    busy = true;
                leds.setColorAt(i, tint.copy(LED_OFF).lerp(colors[i], 0.06 + level[i] * 0.94));
                halos.setColorAt(i, tint.copy(colors[i]).multiplyScalar(level[i] * 0.75));
            }
            if (leds.instanceColor)
                leds.instanceColor.needsUpdate = true;
            if (halos.instanceColor)
                halos.instanceColor.needsUpdate = true;
            rpm = Math.max(0, rpm - dt * 0.9);
            return busy || rpm > 0;
        },
    };
};
