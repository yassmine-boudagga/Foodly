import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const source = await readFile(new URL('../assets/foodly-mark.svg', import.meta.url), 'utf8')
const definitions = source.match(/<defs>[\s\S]*?<\/defs>/)?.[0]
const mark = source.match(/<g id="foodly-mark"[^>]*>[\s\S]*?<\/g>/)?.[0]
const background = source.match(/<rect id="background"[\s\S]*?\/>/)?.[0]

if (!definitions || !mark || !background) {
  throw new Error('The Foodly SVG source must contain its background and mark layers.')
}

const svg = (content) => Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">${definitions}${content}</svg>`,
)
const backgroundSvg = svg(background)
const iconSvg = svg(`${background}${mark}`)
const foregroundSvg = svg(mark)
const monochromeSvg = svg(mark.replace(/#ffe18a/g, '#fff'))
const assetPath = (filename) => fileURLToPath(new URL(`../assets/${filename}`, import.meta.url))

await sharp(iconSvg).flatten({ background: '#5b46f0' }).png().toFile(assetPath('icon.png'))
await sharp(foregroundSvg).png().toFile(assetPath('android-icon-foreground.png'))
await sharp(backgroundSvg).flatten({ background: '#5b46f0' }).png().toFile(assetPath('android-icon-background.png'))
await sharp(monochromeSvg).png().toFile(assetPath('android-icon-monochrome.png'))
await sharp(foregroundSvg).png().toFile(assetPath('splash-icon.png'))
await sharp(iconSvg).resize(64, 64).flatten({ background: '#5b46f0' }).png().toFile(assetPath('favicon.png'))

console.log('Foodly icons generated from assets/foodly-mark.svg.')
