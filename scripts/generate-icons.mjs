import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const svgPath = path.join(root, 'public', 'icon.svg');
const svgSource = fs.readFileSync(svgPath, 'utf8');

// Standard 192x192 and 512x512 icons
await sharp(Buffer.from(svgSource), { density: 384 })
  .resize(192, 192)
  .png()
  .toFile(path.join(root, 'public', 'icon-192.png'));

await sharp(Buffer.from(svgSource), { density: 384 })
  .resize(512, 512)
  .png()
  .toFile(path.join(root, 'public', 'icon-512.png'));

// Maskable 512x512 icon: full-bleed #0B0D10 background with emblem inside the 80% safe zone
const maskableSvg = svgSource
  .replace('rx="112"', 'rx="0"')
  .replace(
    '<g fill="none" stroke-linecap="round">',
    '<g fill="none" stroke-linecap="round" transform="translate(256 256) scale(0.8) translate(-256 -256)">'
  );

await sharp(Buffer.from(maskableSvg), { density: 384 })
  .resize(512, 512)
  .png()
  .toFile(path.join(root, 'public', 'icon-512-maskable.png'));

for (const name of ['icon-192.png', 'icon-512.png', 'icon-512-maskable.png']) {
  const full = path.join(root, 'public', name);
  const meta = await sharp(full).metadata();
  const stat = fs.statSync(full);
  console.log(`${name}: ${meta.width}x${meta.height}, ${stat.size} bytes`);
}
