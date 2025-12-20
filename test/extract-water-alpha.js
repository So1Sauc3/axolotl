import fs from 'fs'
import sharp from 'sharp'

const INPUT = 'water_still.png'
const FRAME_SIZE = 16
const FRAME_COUNT = 32

async function extract() {
  const baseImage = sharp(INPUT)
  const meta = await baseImage.metadata()

  if (meta.width !== 16 || meta.height !== 512) {
    throw new Error(`Expected 16x512 PNG, got ${meta.width}x${meta.height}`)
  }

  const frames = []
  const binary = Buffer.alloc(FRAME_COUNT * FRAME_SIZE * FRAME_SIZE)

  let binOffset = 0

  for (let f = 0; f < FRAME_COUNT; f++) {
    const { data, info } = await baseImage
      .clone() // 🔑 IMPORTANT
      .extract({
        left: 0,
        top: f * FRAME_SIZE,
        width: FRAME_SIZE,
        height: FRAME_SIZE
      })
      .raw()
      .toBuffer({ resolveWithObject: true })

    const channels = info.channels // 3 (RGB) or 4 (RGBA)
    const frame = new Float32Array(FRAME_SIZE * FRAME_SIZE)

    for (let i = 0; i < frame.length; i++) {
      const r = data[i * channels] // grayscale → R channel
      const alpha = r / 255

      frame[i] = alpha
      binary[binOffset++] = r
    }

    frames.push(Array.from(frame))
  }

  fs.writeFileSync(
    'water_alpha_frames.json',
    JSON.stringify({
      frameSize: FRAME_SIZE,
      frameCount: FRAME_COUNT,
      frames
    })
  )

  fs.writeFileSync('water_alpha_frames.bin', binary)

  console.log('✔ Alpha frames extracted successfully')
}

extract().catch(err => {
  console.error(err)
  process.exit(1)
})
