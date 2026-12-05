// Code 128 barcode (subset B for any printable ASCII, subset C for an even number of digits) rendered as SVG.
// No dependency: patterns are the standard 107 bar/space width sequences (each sums to 11 modules, stop is 13).

const P = (
  "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 " +
  "221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 " +
  "231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 " +
  "314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 " +
  "111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 " +
  "114131 311141 411131 211412 211214 211232 2331112"
).split(" ");

const START_B = 104;
const START_C = 105;
const STOP = 106;

/** Code 128 symbol values for the text. */
export function code128Values(text: string): number[] {
  const useC = /^\d+$/.test(text) && text.length % 2 === 0 && text.length >= 4;
  const vals: number[] = [];
  if (useC) {
    vals.push(START_C);
    for (let i = 0; i < text.length; i += 2) vals.push(Number(text.slice(i, i + 2)));
  } else {
    vals.push(START_B);
    for (const ch of text) {
      const c = ch.charCodeAt(0);
      vals.push(c >= 32 && c <= 126 ? c - 32 : 0); // anything else prints as a space
    }
  }
  let sum = vals[0];
  for (let i = 1; i < vals.length; i++) sum += vals[i] * i;
  vals.push(sum % 103, STOP);
  return vals;
}

/** Bar/space module widths, starting with a bar. */
export function code128Modules(text: string): number[] {
  return code128Values(text).flatMap((v) => P[v].split("").map(Number));
}

export const CODE128_PATTERNS = P;

/** An <svg> string: black bars on white, with a 10 module quiet zone either side. */
export function code128Svg(text: string, opts: { height?: number; moduleWidth?: number } = {}): string {
  const mw = opts.moduleWidth ?? 1.6;
  const h = opts.height ?? 40;
  const mods = code128Modules(text);
  const quiet = 10;
  let x = quiet;
  let bars = "";
  mods.forEach((w, i) => {
    if (i % 2 === 0) bars += `<rect x="${(x * mw).toFixed(2)}" y="0" width="${(w * mw).toFixed(2)}" height="${h}"/>`;
    x += w;
  });
  const width = ((x + quiet) * mw).toFixed(2);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${h}" width="100%" height="${h}" preserveAspectRatio="none" shape-rendering="crispEdges" fill="#000">${bars}</svg>`;
}
