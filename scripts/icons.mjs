// Renders the PNG icons and the social preview image from SVG. Run: npm run icons
import { Resvg } from '@resvg/resvg-js';
import { readFileSync, writeFileSync } from 'node:fs';

const favicon = readFileSync('public/favicon.svg', 'utf8');
const square = (size, pad = 0) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${-pad} ${-pad} ${128 + pad * 2} ${128 + pad * 2}">` +
  `<rect x="${-pad}" y="${-pad}" width="${128 + pad * 2}" height="${128 + pad * 2}" fill="#FFE66D"/>` +
  favicon.replace(/<svg[^>]*>/, '').replace('</svg>', '') +
  `</svg>`;

const render = (svg, width) => new Resvg(svg, { fitTo: { mode: 'width', value: width }, font: { loadSystemFonts: true } }).render().asPng();

writeFileSync('public/icon-192.png', render(square(192, 14), 192));
writeFileSync('public/icon-512.png', render(square(512, 14), 512));
writeFileSync('public/apple-touch-icon.png', render(square(180, 6), 180));

const og = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#FFF6EC"/>
  <circle cx="1080" cy="90" r="160" fill="#FFE66D"/>
  <circle cx="120" cy="590" r="180" fill="#9EE6CF"/>
  <g transform="translate(110 150) scale(2.6)">${favicon.replace(/<svg[^>]*>/, '').replace('</svg>', '')}</g>
  <text x="520" y="300" font-family="Arial Rounded MT Bold, Nunito, Segoe UI, Arial" font-weight="900" font-size="104" fill="#2B2D42">Chonk Club</text>
  <text x="524" y="380" font-family="Nunito, Segoe UI, Arial" font-weight="700" font-size="40" fill="#2B2D42">Lose weight together.</text>
  <text x="524" y="432" font-family="Nunito, Segoe UI, Arial" font-weight="700" font-size="40" fill="#E5566F">Roast each other lovingly.</text>
</svg>`;
writeFileSync('public/og.png', render(og, 1200));
console.log('icons written');
