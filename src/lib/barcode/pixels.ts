export interface Region {
  x: number
  y: number
  width: number
  height: number
}

// Reads a region of a camera frame or photo as RGBA pixels of the given size.
export type PixelReader = (
  source: HTMLVideoElement | ImageBitmap,
  region: Region,
  width: number,
  height: number,
) => Promise<ImageData>

export class CanvasReadBlockedError extends Error {
  constructor() {
    super('This browser blocks reading pixels from a canvas')
    this.name = 'CanvasReadBlockedError'
  }
}

const PROBE_PIXELS = [255, 255, 255, 255, 0, 0, 0, 255]
// Allows the slight noise some browsers add against fingerprinting.
const PROBE_TOLERANCE = 16

// Privacy settings like "Block canvas reading" in Bare hand out blank pixels.
const canReadCanvas = (context: CanvasRenderingContext2D) => {
  context.canvas.width = 2
  context.canvas.height = 1
  context.fillStyle = '#fff'
  context.fillRect(0, 0, 1, 1)
  context.fillStyle = '#000'
  context.fillRect(1, 0, 1, 1)
  return context
    .getImageData(0, 0, 2, 1)
    .data.every(
      (value, index) =>
        Math.abs(value - PROBE_PIXELS[index]) <= PROBE_TOLERANCE,
    )
}

const createCanvasReader =
  (context: CanvasRenderingContext2D): PixelReader =>
  (source, region, width, height) => {
    context.canvas.width = width
    context.canvas.height = height
    // Resizing the canvas resets this.
    context.imageSmoothingQuality = 'high'
    context.drawImage(
      source,
      region.x,
      region.y,
      region.width,
      region.height,
      0,
      0,
      width,
      height,
    )
    return Promise.resolve(context.getImageData(0, 0, width, height))
  }

// WebCodecs reads pixels without a canvas, so canvas blocking does not apply.
const readWithVideoFrame: PixelReader = async (
  source,
  region,
  width,
  height,
) => {
  const bitmap = await createImageBitmap(
    source,
    region.x,
    region.y,
    region.width,
    region.height,
    { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' },
  )
  try {
    const frame = new VideoFrame(bitmap, { timestamp: 0 })
    try {
      const options: VideoFrameCopyToOptions = {
        format: 'RGBA',
        colorSpace: 'srgb',
      }
      const data = new Uint8ClampedArray(width * height * 4)
      // Browsers without RGBA conversion copy frames in their own format.
      if (frame.allocationSize(options) !== data.length) {
        throw new Error(
          `${frame.format ?? 'Unknown'} video frames cannot be read as RGBA`,
        )
      }
      await frame.copyTo(data, options)
      return new ImageData(data, width, height)
    } finally {
      frame.close()
    }
  } finally {
    bitmap.close()
  }
}

export const createPixelReader = (): PixelReader => {
  const context = document
    .createElement('canvas')
    .getContext('2d', { willReadFrequently: true })
  if (context !== null && canReadCanvas(context)) {
    return createCanvasReader(context)
  }
  if ('VideoFrame' in globalThis) return readWithVideoFrame
  throw new CanvasReadBlockedError()
}
