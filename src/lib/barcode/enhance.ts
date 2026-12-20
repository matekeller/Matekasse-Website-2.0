interface Pixels {
  data: Uint8ClampedArray
  width: number
  height: number
}

export type Enhancement = 'smooth' | 'sharpen' | 'contrast' | 'darken'

const SMOOTH_RADIUS = 4
const SHARPEN_SIGMA = 1.5
const SHARPEN_AMOUNT = 1.2
// As a fraction of the image width, about two modules of a QR code that
// fills the frame.
const CONTRAST_RADIUS = 0.045
const CONTRAST_MIN_DEVIATION = 4
const DARKEN_GAMMA = 2.5

const gaussianKernel = (sigma: number) => {
  const radius = Math.ceil(sigma * 3)
  const weights = Array.from({ length: radius * 2 + 1 }, (_, index) =>
    Math.exp(-((index - radius) ** 2) / (2 * sigma * sigma)),
  )
  const total = weights.reduce((sum, weight) => sum + weight, 0)
  return { radius, weights: weights.map((weight) => weight / total) }
}

const SHARPEN_KERNEL = gaussianKernel(SHARPEN_SIGMA)

const DARKEN_TABLE = Uint8ClampedArray.from(
  { length: 256 },
  (_, value) => 255 * (value / 255) ** DARKEN_GAMMA,
)

const luminanceAt = (data: Uint8ClampedArray, i: number) =>
  (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) / 256

const setGray = (data: Uint8ClampedArray, i: number, value: number) => {
  data[i] = data[i + 1] = data[i + 2] = value
  data[i + 3] = 255
}

// Helps with noisy or slightly blurry 1D barcodes. Their bars run vertically,
// so pixels are averaged along the bars to cancel sensor noise and sharpened
// across them to counter defocus. Matrix codes must not use this.
const enhanceLinearCode = (image: Pixels, sharpen: boolean) => {
  const { data, width, height } = image

  // Column-wise prefix sums of luminance make the vertical average O(1).
  const prefix = new Float32Array((height + 1) * width)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      prefix[(y + 1) * width + x] =
        prefix[y * width + x] + luminanceAt(data, (y * width + x) * 4)
    }
  }

  const smoothed = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - SMOOTH_RADIUS)
    const bottom = Math.min(height, y + SMOOTH_RADIUS + 1)
    for (let x = 0; x < width; x++) {
      smoothed[y * width + x] =
        (prefix[bottom * width + x] - prefix[top * width + x]) / (bottom - top)
    }
  }

  const { radius, weights } = SHARPEN_KERNEL
  for (let y = 0; y < height; y++) {
    const row = y * width
    for (let x = 0; x < width; x++) {
      let value = smoothed[row + x]

      if (sharpen) {
        let blurred = 0
        for (let k = -radius; k <= radius; k++) {
          const sampleX = Math.min(width - 1, Math.max(0, x + k))
          blurred += weights[k + radius] * smoothed[row + sampleX]
        }
        value += SHARPEN_AMOUNT * (value - blurred)
      }

      setGray(data, (row + x) * 4, value)
    }
  }
}

// Glare on a screen can leave the dark modules only slightly darker than the
// light ones. Scaling every area to the same contrast brings them back.
const normalizeContrast = (image: Pixels) => {
  const { data, width, height } = image
  const radius = Math.max(1, Math.round(width * CONTRAST_RADIUS))
  const stride = width + 1

  // Summed-area tables make each local mean and deviation O(1).
  const sums = new Float64Array(stride * (height + 1))
  const squares = new Float64Array(stride * (height + 1))
  const luminance = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    let rowSum = 0
    let rowSquares = 0
    for (let x = 0; x < width; x++) {
      const value = luminanceAt(data, (y * width + x) * 4)
      luminance[y * width + x] = value
      rowSum += value
      rowSquares += value * value
      const cell = (y + 1) * stride + x + 1
      sums[cell] = sums[cell - stride] + rowSum
      squares[cell] = squares[cell - stride] + rowSquares
    }
  }

  for (let y = 0; y < height; y++) {
    const top = Math.max(0, y - radius)
    const bottom = Math.min(height, y + radius + 1)
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - radius)
      const right = Math.min(width, x + radius + 1)
      const count = (bottom - top) * (right - left)
      const a = top * stride + left
      const b = top * stride + right
      const c = bottom * stride + left
      const d = bottom * stride + right
      const mean = (sums[d] - sums[b] - sums[c] + sums[a]) / count
      const variance =
        (squares[d] - squares[b] - squares[c] + squares[a]) / count -
        mean * mean
      const deviation = Math.max(
        Math.sqrt(Math.max(0, variance)),
        CONTRAST_MIN_DEVIATION,
      )
      setGray(
        data,
        (y * width + x) * 4,
        128 + (64 * (luminance[y * width + x] - mean)) / deviation,
      )
    }
  }
}

// Overexposure makes light modules bleed into dark ones. Darker midtones
// move the threshold toward white and restore their size.
const darkenMidtones = (image: Pixels) => {
  const { data } = image
  for (let i = 0; i < data.length; i += 4) {
    setGray(data, i, DARKEN_TABLE[Math.round(luminanceAt(data, i))])
  }
}

export const enhanceImage = (image: Pixels, enhancement: Enhancement) => {
  switch (enhancement) {
    case 'smooth':
    case 'sharpen':
      enhanceLinearCode(image, enhancement === 'sharpen')
      break
    case 'contrast':
      normalizeContrast(image)
      break
    case 'darken':
      darkenMidtones(image)
      break
  }
}
