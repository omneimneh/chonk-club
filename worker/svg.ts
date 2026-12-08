/**
 * A strict allowlist sanitizer for the small SVG avatars the model draws.
 *
 * The SVG is rebuilt from scratch: only known shape and gradient elements survive,
 * only presentation attributes are kept, and every attribute value must use a tiny
 * character set (no quotes, colons, semicolons, angle brackets or ampersands), so
 * no script, event handler, link, style block or external reference can get through.
 * Text nodes are dropped. The client also renders the result through <img>, where
 * SVG cannot run scripts at all.
 */

const ELEMENTS: Record<string, string> = {
  g: 'g',
  path: 'path',
  circle: 'circle',
  ellipse: 'ellipse',
  rect: 'rect',
  line: 'line',
  polyline: 'polyline',
  polygon: 'polygon',
  defs: 'defs',
  lineargradient: 'linearGradient',
  radialgradient: 'radialGradient',
  stop: 'stop',
  clippath: 'clipPath',
};

const ATTRIBUTES: Record<string, string> = {
  id: 'id',
  d: 'd',
  cx: 'cx',
  cy: 'cy',
  r: 'r',
  rx: 'rx',
  ry: 'ry',
  x: 'x',
  y: 'y',
  x1: 'x1',
  y1: 'y1',
  x2: 'x2',
  y2: 'y2',
  fx: 'fx',
  fy: 'fy',
  width: 'width',
  height: 'height',
  points: 'points',
  fill: 'fill',
  'fill-opacity': 'fill-opacity',
  'fill-rule': 'fill-rule',
  stroke: 'stroke',
  'stroke-width': 'stroke-width',
  'stroke-linecap': 'stroke-linecap',
  'stroke-linejoin': 'stroke-linejoin',
  'stroke-dasharray': 'stroke-dasharray',
  'stroke-opacity': 'stroke-opacity',
  'stroke-miterlimit': 'stroke-miterlimit',
  opacity: 'opacity',
  'clip-rule': 'clip-rule',
  'clip-path': 'clip-path',
  transform: 'transform',
  offset: 'offset',
  'stop-color': 'stop-color',
  'stop-opacity': 'stop-opacity',
  gradientunits: 'gradientUnits',
  gradienttransform: 'gradientTransform',
};

const SAFE_VALUE = /^[A-Za-z0-9#.,%()\s+-]*$/;
const VOID_OK = /^[\s]*$/;

interface Tag {
  name: string;
  closing: boolean;
  selfClosing: boolean;
  attrs: [string, string][];
}

function parseAttrs(source: string): [string, string][] | null {
  const attrs: [string, string][] = [];
  const re = /([A-Za-z_:][-A-Za-z0-9_:.]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>/=`]+)))?/g;
  let consumed = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(source))) {
    if (!VOID_OK.test(source.slice(consumed, m.index))) return null;
    attrs.push([m[1], m[2] ?? m[3] ?? m[4] ?? '']);
    consumed = re.lastIndex;
  }
  return VOID_OK.test(source.slice(consumed)) ? attrs : null;
}

function* tokens(svg: string): Generator<Tag> {
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>|<\?[\s\S]*?\?>|<(\/?)([A-Za-z][A-Za-z0-9:-]*)([^<>]*?)(\/?)>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(svg))) {
    if (!m[2]) continue; // comment, CDATA, doctype, processing instruction
    const attrs = parseAttrs(m[3]);
    if (attrs === null) continue;
    yield { name: m[2].toLowerCase(), closing: m[1] === '/', selfClosing: m[4] === '/', attrs };
  }
}

// Each attribute's value must match its own shape, on top of the SAFE_VALUE character set.
const NUMBER = /^-?(\d+\.?\d*|\.\d+)(e-?\d+)?(%|px)?$/i;
const COLOR = /^(#[0-9a-f]{3,8}|[a-z]{3,20}|rgba?\(\s*[\d.%\s,]+\)|hsla?\(\s*[\d.%\s,]+(deg)?[\d.%\s,]*\)|url\(#[A-Za-z][\w-]*\))$/i;
const PATH = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]*$/;
const POINTS = /^[0-9eE.,\s+-]*$/;
const TRANSFORM = /^(\s*(matrix|translate|scale|rotate|skewX|skewY)\s*\([-+\d.,\se]*\)\s*,?)+\s*$/;
const KEYWORD = /^[a-zA-Z-]{2,20}$/;
const DASHES = /^(none|[\d.\s,]+)$/;

const SHAPES: Record<string, RegExp> = {
  d: PATH,
  points: POINTS,
  transform: TRANSFORM,
  gradienttransform: TRANSFORM,
  fill: COLOR,
  stroke: COLOR,
  'stop-color': COLOR,
  'clip-path': /^(none|url\(#[A-Za-z][\w-]*\))$/,
  'stroke-linecap': KEYWORD,
  'stroke-linejoin': KEYWORD,
  'fill-rule': KEYWORD,
  'clip-rule': KEYWORD,
  gradientunits: KEYWORD,
  'stroke-dasharray': DASHES,
  id: /^[A-Za-z][\w-]{0,40}$/,
};

function cleanValue(name: string, value: string): string | null {
  const v = value.trim();
  if (v.length > 6000 || !SAFE_VALUE.test(v)) return null;
  const shape = SHAPES[name] ?? NUMBER;
  return shape.test(v) ? v : null;
}

/** The sanitized SVG, or null if nothing usable is left. */
export function sanitizeSvg(input: string): string | null {
  const start = input.search(/<svg[\s>]/i);
  const end = input.toLowerCase().lastIndexOf('</svg>');
  if (start < 0) return null;
  const source = input.slice(start, end > start ? end + 6 : undefined);

  let viewBox = '0 0 128 128';
  const out: string[] = [];
  const stack: string[] = [];
  let skipDepth = 0;
  let sawRoot = false;
  let shapes = 0;

  for (const tag of tokens(source)) {
    if (tag.name === 'svg') {
      if (!sawRoot && !tag.closing) {
        sawRoot = true;
        const vb = tag.attrs.find(([n]) => n.toLowerCase() === 'viewbox')?.[1];
        if (vb && /^\s*-?\d+(\.\d+)?([\s,]+-?\d+(\.\d+)?){3}\s*$/.test(vb)) viewBox = vb.trim().replace(/[\s,]+/g, ' ');
      }
      continue;
    }
    const known = ELEMENTS[tag.name];

    if (tag.closing) {
      if (skipDepth > 0) {
        skipDepth -= 1;
        continue;
      }
      if (known && stack[stack.length - 1] === known) {
        stack.pop();
        out.push(`</${known}>`);
      }
      continue;
    }

    if (skipDepth > 0 || !known) {
      if (!tag.selfClosing) skipDepth += 1;
      continue;
    }

    const attrs: string[] = [];
    const seen = new Set<string>();
    const fromStyle: [string, string][] = [];
    for (const [rawName, rawValue] of tag.attrs) {
      if (rawName.toLowerCase() !== 'style') continue;
      for (const decl of rawValue.split(';')) {
        const i = decl.indexOf(':');
        if (i > 0) fromStyle.push([decl.slice(0, i).trim(), decl.slice(i + 1).trim()]);
      }
    }
    for (const [rawName, rawValue] of [...tag.attrs, ...fromStyle]) {
      const name = ATTRIBUTES[rawName.toLowerCase()];
      if (!name) continue;
      const value = cleanValue(rawName.toLowerCase(), rawValue);
      if (value !== null && !seen.has(name)) {
        seen.add(name);
        attrs.push(` ${name}="${value}"`);
      }
    }
    if (!['g', 'defs', 'lineargradient', 'radialgradient', 'stop', 'clippath'].includes(tag.name)) shapes += 1;

    if (tag.selfClosing) {
      out.push(`<${known}${attrs.join('')}/>`);
    } else {
      out.push(`<${known}${attrs.join('')}>`);
      stack.push(known);
    }
    if (out.length > 1200) break;
  }

  while (stack.length) out.push(`</${stack.pop()}>`);
  if (!sawRoot || shapes < 3) return null;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}">${out.join('')}</svg>`;
  return svg.length <= 16000 ? svg : null;
}
