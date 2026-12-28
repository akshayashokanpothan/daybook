// Dot-matrix numbers, drawn as squares so they need no font.
const GLYPHS = {
  0: '01110 10001 10001 10001 10001 10001 01110', 1: '00100 01100 00100 00100 00100 00100 01110',
  2: '01110 10001 00001 00110 01000 10000 11111', 3: '11110 00001 00001 01110 00001 00001 11110',
  4: '00010 00110 01010 10010 11111 00010 00010', 5: '11111 10000 11110 00001 00001 10001 01110',
  6: '00110 01000 10000 11110 10001 10001 01110', 7: '11111 00001 00010 00100 01000 01000 01000',
  8: '01110 10001 10001 01110 10001 10001 01110', 9: '01110 10001 10001 01111 00001 00010 01100',
  d: '00001 00001 01101 10011 10001 10011 01101', h: '10000 10000 10110 11001 10001 10001 10001',
  m: '00000 00000 11010 10101 10101 10101 10101', '/': '00001 00010 00010 00100 01000 01000 10000',
  ' ': '000 000 000 000 000 000 000',
};

export function pixel(text, size = 6) {
  let x = 0;
  let cells = '';
  for (const char of String(text)) {
    const rows = (GLYPHS[char] ?? GLYPHS[' ']).split(' ');
    rows.forEach((row, y) => [...row].forEach((bit, i) => { if (bit === '1') cells += `M${x + i} ${y}h1v1h-1z`; }));
    x += rows[0].length + 1;
  }
  const width = Math.max(x - 1, 1);
  return `<svg class="pixel" width="${width * size}" height="${7 * size}" viewBox="0 0 ${width} 7" shape-rendering="crispEdges" role="img" aria-label="${text}"><path fill="currentColor" d="${cells}"/></svg>`;
}
