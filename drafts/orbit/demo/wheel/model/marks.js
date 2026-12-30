// Everything printed on the wheel, drawn into canvases at load: the insert's tags and rotary scales, the lettering of
// the caps, knobs and drums, and the team's plate on the back, whose marks come from the brand registry like the car's.
import { CanvasTexture, PlaneGeometry, SRGBColorSpace } from 'three';
import { CAR_NUMBER } from '../race.js';
import { loadMarks, paintMark } from '../race.js';
import { WHEEL_BUTTONS } from '../buttons.js';
import { DISPLAY_FONT, INK_FONT } from './fonts.js';
import { MM, PRINT, ROTARIES, rotaryAngle, span, spot, THUMBWHEELS } from './layout.js';
import { canvas2d } from './textures.js';
const PX_PER_MM = 6; // about twice the sharpest the wheel is ever shown at
const RED = '#e2221c';
const PAPER = '#eef1f6';
const srgb = (canvas, anisotropy = 1) => {
    const t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = anisotropy;
    return t;
};
// the tyre dial's two rings, dry phases on the right and rain modes on the left
const TYRE_INNER = [
    { from: 0, to: 34, fill: '#22a245', text: '1', ink: '#0b1a10' },
    { from: 34, to: 66, fill: '#f0b400', text: '2', ink: '#1a1405' },
    { from: 66, to: 98, fill: '#ef7a14', text: '3', ink: '#1a0d05' },
    { from: 98, to: 124, fill: PAPER },
    { from: 124, to: 152, fill: RED, text: 'BOX', ink: PAPER },
    { from: 152, to: 180, fill: PAPER },
    { from: 180, to: 238, fill: '#1c4fd0', text: 'LOCK SLIP', ink: PAPER },
    { from: 238, to: 282, fill: '#36b7e6', text: 'COOL SLIP', ink: '#06202a' },
    { from: 282, to: 306, fill: PAPER },
    { from: 306, to: 332, fill: '#46d0b4', text: 'HIGH', ink: '#06251e' },
    { from: 332, to: 360, fill: '#7fdc3c', text: 'LOW', ink: '#10250a' },
];
const TYRE_OUTER = [
    { from: 0, to: 180, fill: '#0b0c0f' },
    { from: 180, to: 238, fill: '#1f7be0', text: 'WET', ink: PAPER },
    { from: 238, to: 282, fill: '#58cdf0', text: 'INTER', ink: '#06202a' },
    { from: 282, to: 306, fill: '#0b0c0f' },
    { from: 306, to: 360, fill: '#c9cdd4', text: 'SLIP', ink: '#15171b' },
];
const MODE_RING = [
    { from: 0, to: 360, fill: '#0b0c0f' },
    { from: 118, to: 142, fill: '#1fa04a' },
    { from: 186, to: 212, fill: '#f0b400', text: 'Q+', ink: '#1a1405' },
    { from: 236, to: 264, fill: RED, text: 'START', ink: PAPER },
];
/** The print over the insert plate, transparent where the plate shows. */
export const insertTexture = (anisotropy) => {
    const [canvas, x] = canvas2d(PRINT.w * PX_PER_MM, PRINT.h * PX_PER_MM);
    // millimetres from the wheel's centre, y down as canvases run
    x.translate(canvas.width / 2, canvas.height / 2);
    x.scale(PX_PER_MM, PX_PER_MM);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    const text = (str, px, py, size, ink, weight = 700) => {
        x.font = `${weight} ${size}px ${INK_FONT}`;
        x.fillStyle = ink;
        x.fillText(str, px, py);
    };
    /** A string set along the circle of radius r at deg clockwise from the top, turned to read from outside the dial. */
    const along = (str, r, deg, size, ink) => {
        x.font = `700 ${size}px ${INK_FONT}`;
        x.fillStyle = ink;
        const under = deg > 90 && deg < 270;
        const letters = [...str];
        const widths = letters.map((l) => x.measureText(l).width + size * 0.06);
        let at = -widths.reduce((a, b) => a + b, 0) / 2;
        letters.forEach((letter, i) => {
            const a = (at + widths[i] / 2) / r;
            at += widths[i];
            x.save();
            x.rotate((deg * Math.PI) / 180 + (under ? -a : a));
            x.translate(0, -r);
            if (under)
                x.rotate(Math.PI);
            x.fillText(letter, 0, 0);
            x.restore();
        });
    };
    const ring = (cx, cy, r0, r1, bands, size) => {
        x.save();
        x.translate(cx, -cy);
        for (const { from, to, fill, text: label, ink } of bands) {
            const a0 = ((from - 90) * Math.PI) / 180;
            const a1 = ((to - 90) * Math.PI) / 180;
            x.beginPath();
            x.arc(0, 0, r1, a0, a1);
            x.arc(0, 0, r0, a1, a0, true);
            x.closePath();
            x.fillStyle = fill;
            x.fill();
            if (to - from < 360) {
                x.strokeStyle = 'rgba(10,11,14,0.8)';
                x.lineWidth = 0.25;
                x.stroke();
            }
            if (label)
                along(label, (r0 + r1) / 2, (from + to) / 2, size, ink ?? PAPER);
        }
        x.restore();
    };
    const [tyre, , , , mode] = ROTARIES;
    ring(tyre.x, tyre.y, span(93), span(110), TYRE_INNER, 2);
    ring(tyre.x, tyre.y, span(110), span(127), TYRE_OUTER, 2.3);
    ring(mode.x, mode.y, span(86), span(123), MODE_RING, 2.7);
    x.save();
    x.translate(mode.x, -mode.y);
    x.strokeStyle = PAPER;
    x.lineWidth = 0.45;
    for (let i = 0; i < 12; i++) {
        const deg = i * 30 + 15;
        // the coloured bands carry no tick
        if (MODE_RING.some((band) => band.to - band.from < 360 && deg > band.from && deg < band.to))
            continue;
        x.save();
        x.rotate((deg * Math.PI) / 180);
        x.beginPath();
        x.moveTo(0, -span(88));
        x.lineTo(0, -span(121));
        x.stroke();
        x.restore();
    }
    for (const [label, deg, size] of [['RACE', -30, 2.5], ['+', 0, 3.4], ['+ +', 30, 3], ['–', -56, 3.4], ['– –', -80, 3]])
        along(label, span(105), deg, size, PAPER);
    x.restore();
    const tag = (label, px, py) => {
        const [cx, cy] = spot(px, py);
        x.save();
        x.translate(cx, -cy);
        x.rotate(0.05);
        x.fillStyle = RED;
        x.fillRect(-6.4, -2.4, 12.8, 4.8);
        text(label, 0, 0.2, 3.6, PAPER);
        x.restore();
    };
    tag('PULL', 1410, 156);
    tag('PUSH', 1352, 350);
    const [sx, sy] = spot(1192, 775);
    text('PIT', sx, -sy - 1.6, 3, PAPER, 600);
    text('STOP', sx, -sy + 1.6, 3, PAPER, 600);
    const [hx, hy] = spot(786, 890);
    x.fillStyle = '#08090b';
    x.fillRect(hx - 8.4, -hy - 2, 16.8, 4);
    text('HS DIFF', hx, -hy + 0.2, 2.9, PAPER, 600);
    return srgb(canvas, anisotropy);
};
// #endregion
// #region lettering on moving parts: one atlas, a quad per word
const CELL = 128;
const GRID = 8;
export const createLettering = (anisotropy) => {
    const [canvas, x] = canvas2d(CELL * GRID, CELL * GRID);
    const cells = new Map();
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    const cell = (key, draw) => {
        const i = cells.size;
        cells.set(key, i);
        x.save();
        x.translate(((i % GRID) + 0.5) * CELL, (Math.floor(i / GRID) + 0.5) * CELL);
        draw();
        x.restore();
    };
    const fit = (str, max, size, weight = 700) => {
        let s = size;
        x.font = `${weight} ${s}px ${INK_FONT}`;
        while (x.measureText(str).width > max && s > 10)
            x.font = `${weight} ${(s -= 2)}px ${INK_FONT}`;
        return s;
    };
    for (const b of WHEEL_BUTTONS) {
        if (!b.ink)
            continue;
        const ink = b.ink;
        cell(b.code, () => {
            x.fillStyle = ink;
            if (b.code === 'BB-' || b.code === 'BB+') {
                fit('BB', 78, 50);
                x.fillText('BB', 0, -12);
                x.fillText(b.code === 'BB-' ? '–' : '+', 0, 28);
            }
            else if (b.code === 'N' || b.code === 'PIT' || b.code === 'RADIO') {
                // set on an arc under the cap's peg, as they are cut
                const r = b.code === 'N' ? 26 : 34;
                const size = b.code === 'N' ? 46 : b.code === 'PIT' ? 40 : 28;
                x.font = `700 ${size}px ${INK_FONT}`;
                const letters = [...b.code];
                const step = (size * 0.74) / r;
                letters.forEach((letter, i) => {
                    x.save();
                    x.rotate(-(i - (letters.length - 1) / 2) * step);
                    x.fillText(letter, 0, r);
                    x.restore();
                });
            }
            else {
                fit(b.code, 92, 48);
                x.fillText(b.code.replace('-', '–'), 0, 2);
            }
        });
    }
    for (const { label } of ROTARIES)
        cell(label, () => {
            x.fillStyle = PAPER;
            fit(label, 104, 44);
            x.fillText(label, 0, 2);
        });
    for (const { label } of THUMBWHEELS)
        cell(label, () => {
            x.fillStyle = PAPER;
            const pitch = 112 / label.length;
            x.font = `700 ${Math.min(32, pitch * 1.05)}px ${INK_FONT}`;
            [...label].forEach((letter, i) => x.fillText(letter, 0, (i - (label.length - 1) / 2) * pitch));
        });
    for (let n = 1; n <= 12; n++)
        cell(`#${n}`, () => {
            x.fillStyle = PAPER;
            x.font = `600 86px ${INK_FONT}`;
            x.fillText(String(n), 0, 6);
        });
    cell('PC', () => {
        x.fillStyle = PAPER;
        x.font = `700 40px ${INK_FONT}`;
        x.fillText('PC +', 0, 2);
    });
    const texture = srgb(canvas, anisotropy);
    return {
        texture,
        quad(key, sizeMm) {
            const i = cells.get(key);
            if (i === undefined)
                throw new Error(`wheel: no lettering ${key}`);
            const g = new PlaneGeometry(sizeMm * MM, sizeMm * MM);
            const uv = g.getAttribute('uv');
            for (let k = 0; k < 4; k++)
                uv.setXY(k, ((i % GRID) + uv.getX(k)) / GRID, 1 - (Math.floor(i / GRID) + 1 - uv.getY(k)) / GRID);
            return g;
        },
        dispose: () => texture.dispose(),
    };
};
/** The strip round a drum: 1 to 12, one each 30 degrees, with the ribs between them. */
export const drumTexture = () => {
    const STEP = 64;
    const [canvas, x] = canvas2d(STEP * 12, 64);
    x.fillStyle = '#0b0c0e';
    x.fillRect(0, 0, canvas.width, canvas.height);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    for (let i = 0; i < 12; i++) {
        x.fillStyle = '#2b2d32';
        x.fillRect(i * STEP - 3, 0, 6, 64);
        x.save();
        x.translate((i + 0.5) * STEP, 32);
        x.rotate(Math.PI / 2);
        x.fillStyle = PAPER;
        x.font = `600 46px ${INK_FONT}`;
        x.fillText(String(12 - i), 0, 3);
        x.restore();
    }
    return srgb(canvas, 4);
};
// #endregion
// #region the back
/** Draws now with what is at hand and again once the marks have loaded. */
const withMarks = (w, h, ids, draw) => {
    const [canvas, x] = canvas2d(w, h);
    draw(x, null);
    const texture = srgb(canvas, 8);
    void loadMarks(ids).then((marks) => {
        x.clearRect(0, 0, w, h);
        draw(x, marks);
        texture.needsUpdate = true;
    });
    return texture;
};
/** The team's lockup, a rule, and the driver's number over his name, 128 by 32 mm. */
export const plateTexture = () => withMarks(1280, 320, ['red-bull-racing'], (x, marks) => {
    const logo = marks?.get('red-bull-racing');
    if (logo)
        paintMark(x, logo, { id: 'red-bull-racing' }, 40, 0, 690, 320);
    x.fillStyle = PAPER;
    x.fillRect(768, 24, 4, 272);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = '#d4101c';
    x.fontStretch = 'semi-expanded';
    x.font = `italic 900 230px ${DISPLAY_FONT}`;
    x.fillText(String(CAR_NUMBER), 1010, 122);
    x.fontStretch = 'normal';
    x.fillStyle = PAPER;
    x.textAlign = 'left';
    x.font = `500 46px ${INK_FONT}`;
    x.fillText('MAX', 806, 272);
    x.font = `700 46px ${INK_FONT}`;
    x.fillText('VERSTAPPEN', 916, 272);
});
/** The title partner's name along the top edge, 104 by 13 mm. */
export const topTexture = () => withMarks(1040, 130, ['oracle'], (x, marks) => {
    const logo = marks?.get('oracle');
    if (logo)
        paintMark(x, logo, { id: 'oracle', tint: '#ffffff', pad: 0.04 }, 0, 0, 1040, 130);
});
// #endregion
/** Where a rotary's digit window sits on its base, mm from the knob's axis. */
export const windowAt = (radius, pos) => {
    const a = rotaryAngle(pos);
    return [Math.cos(a) * radius, Math.sin(a) * radius, a - Math.PI / 2];
};
