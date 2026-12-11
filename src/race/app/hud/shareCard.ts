// The result as a picture for a share sheet: 1200 by 630, the shape chat apps and social posts preview well. Drawn once
// when the result shows, so Share can hand it over inside the tap that asked for it.
import { COPY, fill } from '../../content';
import type { IFinishView, TVenueId } from '../../contracts';
import { VENUES } from '../../venues';
import { medalFor } from '../../game/medal';
import { points, tokensLabel } from './format';

const W = 1200;
const H = 630;
const PAD = 72;
const INK = { top: '#111735', bottom: '#070a14', text: '#f3efe7', muted: '#a8b1c8', sun: '#ffc21a' } as const;
const ACCENT: Readonly<Record<TVenueId, string>> = { vegas: '#ff3df2', monaco: '#ffc21a' };
// the page's own faces, loaded by the time a result shows: Saira draws the title, Geist Mono the numbers
const DISPLAY = "'Saira', 'Arial Black', sans-serif";
const MONO = "'Geist Mono', ui-monospace, monospace";
const TITLE_PX = 168;

/** A place exists only in a field: a solo or collect run has its points for a headline. */
const racedField = (result: IFinishView) => result.mode === 'compete' && result.fieldSize > 1;

/** The time and the tokens, with the points between them after a field race (the title has the place; the medal sits
 * with the tokens that earned it) or the best combo after them otherwise (the title has the points). */
const stats = (result: IFinishView): readonly (readonly [label: string, value: string])[] => {
  const time = [COPY.finish.time, result.raceTime] as const;
  const count = `${result.collected}/${result.tokens}`;
  return racedField(result)
    ? [time, [COPY.finish.points, points(result.points)], [tokensLabel(medalFor(result.collected, result.tokens)), count]]
    : [time, [COPY.finish.collected, count], [COPY.finish.combo, fill(COPY.hud.combo, { n: result.bestCombo })]];
};

const checkers = (ctx: CanvasRenderingContext2D, x: number, y: number, cell: number, columns: number) => {
  for (let column = 0; column < columns; column++)
    for (let row = 0; row < 2; row++) {
      ctx.fillStyle = (column + row) % 2 ? INK.bottom : INK.text;
      ctx.fillRect(x + column * cell, y + row * cell, cell, cell);
    }
};

/** The PNG of the result card; null where the browser cannot draw or encode one. */
export const drawShareCard = (result: IFinishView): Promise<Blob | null> => {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return Promise.resolve(null);
  const accent = ACCENT[result.venue];
  const venue = VENUES[result.venue];

  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, INK.top);
  sky.addColorStop(1, INK.bottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.85, H * 0.1, 0, W * 0.85, H * 0.1, 560);
  glow.addColorStop(0, `${accent}66`);
  glow.addColorStop(1, `${accent}00`);
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  checkers(ctx, PAD, PAD, 14, 14);
  ctx.fillStyle = accent;
  ctx.font = `600 26px ${MONO}`;
  ctx.fillText(venue.title.toUpperCase(), PAD, PAD + 84);

  // the title takes the width it can: a long points line draws smaller instead of running off the card
  const title = result.title.toUpperCase();
  ctx.font = `italic 900 ${TITLE_PX}px ${DISPLAY}`;
  const fit = Math.min(1, (W - PAD * 2) / ctx.measureText(title).width);
  ctx.font = `italic 900 ${Math.floor(TITLE_PX * fit)}px ${DISPLAY}`;
  ctx.fillStyle = !racedField(result) || result.position === 1 ? INK.sun : INK.text;
  ctx.fillText(title, PAD, 330);

  stats(result).forEach(([label, value], i) => {
    const x = PAD + i * 340;
    ctx.fillStyle = INK.muted;
    ctx.font = `600 20px ${MONO}`;
    ctx.fillText(label.toUpperCase(), x, 440);
    ctx.fillStyle = INK.text;
    ctx.font = `600 52px ${MONO}`;
    ctx.fillText(value, x, 500);
  });

  ctx.fillStyle = INK.muted;
  ctx.font = `500 22px ${MONO}`;
  ctx.fillText(`${location.host}${venue.page.path}`, PAD, H - PAD + 12);
  return new Promise((done) => canvas.toBlob(done, 'image/png'));
};
