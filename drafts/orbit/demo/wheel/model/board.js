// The electronics between the insert and the shell: the main board with its processor, connectors and the loom's plugs.
import { Group, Mesh, MeshStandardMaterial, SRGBColorSpace, CanvasTexture } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { MM, spot } from './layout.js';
import { bake, mirrored, rounded, slab } from './shapes.js';
import { canvas2d } from './textures.js';
const BOARD = mirrored([[896, 90], [560, 96], [520, 150], [520, 330], [560, 420], [560, 620], [500, 660], [520, 900], [590, 1020], [896, 1020]].map(([x, y]) => spot(x, y)));
const FRONT = -4;
/** Copper traces fanning out of the processor on dark green solder mask; repeats once over the board's box. */
const traces = () => {
    const N = 1024;
    const [canvas, x] = canvas2d(N, N);
    x.fillStyle = '#0c2a22';
    x.fillRect(0, 0, N, N);
    let seed = 31;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    x.lineWidth = 3;
    x.lineJoin = 'round';
    for (let i = 0; i < 150; i++) {
        let px = Math.round(random() * 64) * 16;
        let py = Math.round(random() * 64) * 16;
        x.strokeStyle = i % 5 === 0 ? 'rgba(216,165,69,0.7)' : 'rgba(64,140,108,0.75)';
        x.beginPath();
        x.moveTo(px, py);
        for (let k = 0; k < 4; k++) {
            const length = (2 + Math.floor(random() * 9)) * 16;
            const turn = Math.floor(random() * 8) * (Math.PI / 4);
            px += Math.round(Math.cos(turn)) * length;
            py += Math.round(Math.sin(turn)) * length;
            x.lineTo(px, py);
        }
        x.stroke();
        x.fillStyle = 'rgba(226,190,110,0.9)';
        x.beginPath();
        x.arc(px, py, 5, 0, Math.PI * 2);
        x.fill();
    }
    const t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    t.repeat.set(1 / 160, 1 / 180);
    t.offset.set(0.5, 0.5);
    return t;
};
export const buildBoard = (m) => {
    const group = new Group();
    const mask = new MeshStandardMaterial({ map: traces(), roughness: 0.45, metalness: 0.2 });
    const board = new Mesh(slab(rounded(BOARD, 4), 1.2, 0.2, 1), mask);
    board.position.z = FRONT * MM;
    group.add(board);
    const block = (x, y, w, h, d, material) => {
        const box = new Mesh(new RoundedBoxGeometry(w * MM, h * MM, d * MM, 1, 0.3 * MM), m[material]);
        box.position.set(x * MM, y * MM, (FRONT + d / 2) * MM);
        group.add(box);
    };
    block(0, 34, 26, 26, 1.8, 'chip'); // the processor
    block(0, 34, 17, 17, 2.3, 'steel');
    for (const [x, y] of [[-30, 42], [-30, 26], [30, 42], [30, 26]])
        block(x, y, 12, 8, 1.4, 'chip');
    for (const [x, y, w] of [[-46, 70, 20], [46, 70, 20], [0, 86, 44], [0, -62, 38]]) {
        block(x, y, w, 7, 3.2, 'white');
        for (let k = 0; k < Math.floor(w / 2.4); k++)
            block(x - w / 2 + 1.6 + k * 2.4, y, 0.9, 4.4, 3.6, 'gold');
    }
    for (const side of [-1, 1]) {
        for (let k = 0; k < 9; k++)
            block(side * 52, 50 - k * 7, 3, 1.6, 0.9, k % 3 === 0 ? 'gold' : 'chip');
        for (let k = 0; k < 4; k++)
            block(side * (18 + k * 9), -20, 4.4, 6, 4.4, 'steel');
        block(side * 34, -44, 14, 14, 1.5, 'chip');
    }
    return bake(group);
};
