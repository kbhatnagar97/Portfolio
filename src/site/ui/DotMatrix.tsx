import { useId } from 'react';

// A 5 by 7 LED face, as on a timing screen: lit dots over a faint grid of unlit ones. One path per state, so a long
// number costs two elements, not a few hundred.
const GLYPHS: Readonly<Record<string, readonly string[]>> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11111', '00010', '00100', '00010', '00001', '10001', '01110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
  '.': ['0', '0', '0', '0', '0', '0', '1'],
  ':': ['0', '0', '1', '0', '0', '1', '0'],
  ' ': ['00', '00', '00', '00', '00', '00', '00'],
};
const R = 0.4;
const dot = (x: number, y: number) => `M${Math.round((x - R) * 10) / 10} ${y}a${R} ${R} 0 1 0 ${2 * R} 0a${R} ${R} 0 1 0 ${-2 * R} 0`;

const layout = (text: string) => {
  let lit = '';
  let x = 0;
  for (const ch of text) {
    const g = GLYPHS[ch] ?? GLYPHS[' '];
    g.forEach((row, y) => {
      for (let c = 0; c < row.length; c++) if (row[c] === '1') lit += dot(x + c + 0.5, y + 0.5);
    });
    x += g[0].length + 1;
  }
  return { lit, width: Math.max(1, x - 1) };
};

interface IDotMatrixProps {
  text: string;
  /** What a screen reader hears; defaults to the text. */
  label?: string;
  className?: string;
}

/** Text in dots, 1em tall: size it with font-size, the width follows. Characters: digits, P, slash, dot, colon and space. */
const DotMatrix = ({ text, label, className = '' }: IDotMatrixProps) => {
  // React's ids carry characters a url(#...) reference cannot hold
  const id = `dm${useId().replace(/[^\w-]/g, '')}`;
  const { lit, width } = layout(text);
  return (
    <svg className={`dots ${className}`} viewBox={`0 0 ${width} 7`} role='img' aria-label={label ?? text}>
      <defs>
        <pattern id={id} width='1' height='1' patternUnits='userSpaceOnUse'>
          <circle cx='0.5' cy='0.5' r={R} />
        </pattern>
      </defs>
      <rect className='dots__off' width={width} height='7' fill={`url(#${id})`} />
      <path className='dots__on' d={lit} />
    </svg>
  );
};

export default DotMatrix;
