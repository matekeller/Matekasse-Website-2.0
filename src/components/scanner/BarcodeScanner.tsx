'use client'
import {
  Camera,
  Flashlight,
  FlashlightOff,
  RefreshCw,
  SwitchCamera,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import {
  CameraCapabilities,
  applyCameraSettings,
  describeCameraError,
  getCapabilities,
  isCameraSupported,
  listCameras,
  openCamera,
  stopStream,
} from '@/lib/barcode/camera'
import {
  Decoder,
  WebAssemblyUnavailableError,
  loadDecoder,
  needsConfirmation,
} from '@/lib/barcode/decoder'
import { Enhancement, enhanceImage } from '@/lib/barcode/enhance'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'

// Frame drawn on screen, as fractions of the 4:3 preview.
const VIEWFINDER = { x: 0.075, y: 0.275, width: 0.85, height: 0.45 }
// Square, as 0.525 of the width is as long as 0.7 of the height.
const QR_CODE_VIEWFINDER = { x: 0.2375, y: 0.15, width: 0.525, height: 0.7 }
// Decode slightly more than the frame to tolerate imprecise aiming.
const DECODE_MARGIN = 0.05
const SCAN_INTERVAL_MS = 100
// Frames cycle through these passes, as each one reads different cases:
// noisy small codes need smoothing, blurry ones sharpening, large ones less
// detail. The plain passes also cover rotated and 2D codes.
const DECODE_PASSES: { maxWidth: number; enhance: Enhancement | null }[] = [
  { maxWidth: 1440, enhance: null },
  { maxWidth: 1440, enhance: 'smooth' },
  { maxWidth: 1440, enhance: 'sharpen' },
  { maxWidth: 860, enhance: null },
]
// QR codes on screens suffer from glare and overexposure instead.
const QR_CODE_PASSES: typeof DECODE_PASSES = [
  { maxWidth: 1440, enhance: null },
  { maxWidth: 1440, enhance: 'contrast' },
  { maxWidth: 1440, enhance: 'darken' },
]
const CONFIRM_WINDOW_MS = 1500
const PREFERRED_ZOOM = 2
// Screens are much brighter than their surroundings, so cameras overexpose
// them, which washes out the code.
const QR_CODE_EXPOSURE_COMPENSATION = -1
// Some phones, like the Fairphone 5, stop autofocusing for browsers after the
// first try, so focus is triggered again until a code is found.
const REFOCUS_INTERVAL_MS = 3000
const REFOCUS_HOLD_MS = 1000
// Photos from the camera app are sharp, and this is still plenty of detail.
const PHOTO_MAX_SIZE = 1600
const CAMERA_STORAGE_KEY = 'matekasse.scanner.camera'
// A single bad frame should not stop scanning.
const MAX_FRAME_FAILURES = 5

const WEBASSEMBLY_MESSAGE =
  'The barcode reader needs WebAssembly, which this browser has turned off, usually through a security setting. Allow it for this site, or type the ID instead.'
const LOAD_MESSAGE =
  'The barcode reader could not be loaded. Check the connection, then try again.'
const DECODE_MESSAGE =
  'The barcode reader stopped working. Try again, or type the ID instead.'

const describeError = (error: unknown) =>
  error instanceof Error ? `${error.name}: ${error.message}` : 'Unknown error'

type Status = 'starting' | 'scanning' | 'done' | 'error'

interface BarcodeScannerProps {
  onScan: (value: string) => void
  // Ignores barcodes, e.g. ones next to the QR code.
  qrCodeOnly?: boolean
}

export const BarcodeScanner = (props: BarcodeScannerProps) => {
  const { onScan, qrCodeOnly = false } = props
  const viewfinder = qrCodeOnly ? QR_CODE_VIEWFINDER : VIEWFINDER
  const videoRef = useRef<HTMLVideoElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<MediaStreamTrack | null>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const onScanRef = useRef(onScan)
  const doneRef = useRef(false)

  const [status, setStatus] = useState<Status>('starting')
  const [error, setError] = useState<string | null>(null)
  const [errorDetail, setErrorDetail] = useState<string | null>(null)
  const [deviceId, setDeviceId] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : (
      localStorage.getItem(CAMERA_STORAGE_KEY)
    ),
  )
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([])
  const [capabilities, setCapabilities] = useState<CameraCapabilities>({})
  const [torchOn, setTorchOn] = useState(false)
  const [zoom, setZoom] = useState<number | null>(null)
  const [restartKey, setRestartKey] = useState(0)
  const [photoMessage, setPhotoMessage] = useState<string | null>(null)
  const [readingPhoto, setReadingPhoto] = useState(false)
  const codeName = qrCodeOnly ? 'QR code' : 'barcode'

  useEffect(() => {
    onScanRef.current = onScan
  }, [onScan])

  const deliver = (text: string) => {
    doneRef.current = true
    if ('vibrate' in navigator) navigator.vibrate(80)
    setStatus('done')
    onScanRef.current(text)
  }

  useEffect(() => {
    let cancelled = false
    // A function, so TypeScript re-checks the flags after each await. A
    // photo can deliver the code while the camera starts.
    const isCancelled = () => cancelled || doneRef.current
    let stream: MediaStream | null = null
    let refocusTimer: number | undefined

    const start = async () => {
      if (isCancelled()) return
      setStatus('starting')
      setError(null)
      setErrorDetail(null)

      if (!isCameraSupported()) {
        setError(
          window.isSecureContext ?
            'This browser cannot access the camera.'
          : 'The camera only works over HTTPS.',
        )
        setStatus('error')
        return
      }

      void loadDecoder().catch(() => undefined)

      try {
        stream = await openCamera(deviceId)
        const video = videoRef.current
        if (isCancelled() || video === null) {
          stopStream(stream)
          return
        }

        video.muted = true
        video.srcObject = stream
        await video.play()

        const [track] = stream.getVideoTracks()
        trackRef.current = track
        const trackCapabilities = getCapabilities(track)

        const focusModes = trackCapabilities.focusMode ?? []
        if (focusModes.includes('continuous')) {
          await applyCameraSettings(track, { focusMode: 'continuous' })
        }
        if (
          focusModes.includes('continuous') &&
          focusModes.includes('single-shot')
        ) {
          refocusTimer = window.setInterval(() => {
            void applyCameraSettings(track, { focusMode: 'single-shot' }).then(
              () =>
                window.setTimeout(() => {
                  void applyCameraSettings(track, { focusMode: 'continuous' })
                }, REFOCUS_HOLD_MS),
            )
          }, REFOCUS_INTERVAL_MS)
        }

        const exposure = trackCapabilities.exposureCompensation
        if (qrCodeOnly && exposure !== undefined) {
          await applyCameraSettings(track, {
            exposureCompensation: Math.min(
              Math.max(QR_CODE_EXPOSURE_COMPENSATION, exposure.min),
              exposure.max,
            ),
          })
        }

        let appliedZoom: number | null = null
        if (trackCapabilities.zoom) {
          const { min, max } = trackCapabilities.zoom
          const preferred = Math.min(Math.max(PREFERRED_ZOOM, min), max)
          if (await applyCameraSettings(track, { zoom: preferred })) {
            appliedZoom = preferred
          }
        }

        const availableCameras = await listCameras()
        if (isCancelled()) return

        setCapabilities(trackCapabilities)
        setZoom(appliedZoom)
        setTorchOn(false)
        setCameras(availableCameras)
        setStatus('scanning')
      } catch (cameraError) {
        if (!isCancelled()) {
          setError(describeCameraError(cameraError))
          setErrorDetail(describeError(cameraError))
          setStatus('error')
        }
      }
    }

    void start()

    return () => {
      cancelled = true
      window.clearInterval(refocusTimer)
      stopStream(stream)
      trackRef.current = null
    }
  }, [deviceId, restartKey, qrCodeOnly])

  // Mobile browsers suspend the camera in the background.
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        trackRef.current?.stop()
      } else {
        setRestartKey((cur) => cur + 1)
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    return () =>
      document.removeEventListener('visibilitychange', onVisibilityChange)
  }, [])

  useEffect(() => {
    if (status !== 'scanning') return

    let stopped = false
    let timer: number | undefined
    let candidate: { text: string; at: number } | null = null
    const passes = qrCodeOnly ? QR_CODE_PASSES : DECODE_PASSES
    let frameIndex = 0
    let failures = 0
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (context !== null) context.imageSmoothingQuality = 'high'

    const fail = (message: string, cause: unknown) => {
      if (stopped) return
      stopped = true
      console.error('Barcode scanner failed', cause)
      setError(message)
      setErrorDetail(describeError(cause))
      setStatus('error')
    }

    const tick = async (decode: Decoder) => {
      const startedAt = performance.now()
      const video = videoRef.current
      const container = containerRef.current

      if (
        context !== null &&
        video !== null &&
        container !== null &&
        video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
        video.videoWidth > 0
      ) {
        const region = getDecodeRegion(video, container, viewfinder)
        const pass = passes[frameIndex % passes.length]
        frameIndex++
        const scale = Math.min(1, pass.maxWidth / region.width)
        canvas.width = Math.max(1, Math.round(region.width * scale))
        canvas.height = Math.max(1, Math.round(region.height * scale))

        try {
          context.drawImage(
            video,
            region.x,
            region.y,
            region.width,
            region.height,
            0,
            0,
            canvas.width,
            canvas.height,
          )
          const imageData = context.getImageData(
            0,
            0,
            canvas.width,
            canvas.height,
          )
          if (pass.enhance !== null) enhanceImage(imageData, pass.enhance)

          const result = await decode(imageData, qrCodeOnly)
          if (stopped) return
          failures = 0

          if (result !== null) {
            const now = performance.now()
            const confirmed =
              !needsConfirmation(result.format) ||
              (candidate?.text === result.text &&
                now - candidate.at < CONFIRM_WINDOW_MS)

            if (confirmed) {
              stopped = true
              deliver(result.text)
              return
            }

            candidate = { text: result.text, at: now }
          }
        } catch (frameError) {
          failures++
          if (failures >= MAX_FRAME_FAILURES) {
            fail(DECODE_MESSAGE, frameError)
            return
          }
        }
      }

      if (!stopped) {
        timer = window.setTimeout(
          () => void tick(decode),
          Math.max(0, SCAN_INTERVAL_MS - (performance.now() - startedAt)),
        )
      }
    }

    void loadDecoder().then(
      (decode) => {
        if (!stopped) void tick(decode)
      },
      (loadError: unknown) => {
        fail(
          loadError instanceof WebAssemblyUnavailableError ? WEBASSEMBLY_MESSAGE
          : LOAD_MESSAGE,
          loadError,
        )
      },
    )

    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [status, qrCodeOnly])

  const readPhoto = async (photo: File) => {
    setReadingPhoto(true)
    setPhotoMessage(null)
    try {
      const decode = await loadDecoder()
      const bitmap = await createImageBitmap(photo)
      const text = await decodePhoto(decode, bitmap, qrCodeOnly)
      bitmap.close()
      if (text === null) {
        setPhotoMessage(
          `No ${codeName} found in the photo. Take it again with the code in the middle and no reflection on it.`,
        )
      } else {
        deliver(text)
      }
    } catch (photoError) {
      console.error('Reading the photo failed', photoError)
      setPhotoMessage(
        `The photo could not be read. ${describeError(photoError)}`,
      )
    } finally {
      setReadingPhoto(false)
    }
  }

  const toggleTorch = async () => {
    const track = trackRef.current
    if (
      track !== null &&
      (await applyCameraSettings(track, { torch: !torchOn }))
    ) {
      setTorchOn(!torchOn)
    }
  }

  const toggleZoom = async () => {
    const track = trackRef.current
    const range = capabilities.zoom
    if (track === null || range === undefined) return

    const zoomedIn = zoom !== null && zoom > range.min
    const next =
      zoomedIn ?
        range.min
      : Math.min(Math.max(PREFERRED_ZOOM, range.min), range.max)
    if (await applyCameraSettings(track, { zoom: next })) {
      setZoom(next)
    }
  }

  const switchCamera = () => {
    const currentId = trackRef.current?.getSettings().deviceId
    const index = cameras.findIndex((camera) => camera.deviceId === currentId)
    const next = cameras[(index + 1) % cameras.length]
    localStorage.setItem(CAMERA_STORAGE_KEY, next.deviceId)
    setDeviceId(next.deviceId)
  }

  const canZoom =
    capabilities.zoom !== undefined &&
    capabilities.zoom.max > capabilities.zoom.min

  return (
    <div className="grid gap-2">
      <div
        ref={containerRef}
        className="relative aspect-[4/3] w-full overflow-hidden rounded-md bg-black"
      >
        <video
          ref={videoRef}
          className="absolute inset-0 size-full object-cover"
          playsInline
          muted
          autoPlay
          disablePictureInPicture
          aria-label="Camera preview"
        />

        {status !== 'error' && (
          <div
            aria-hidden
            className={cn(
              'pointer-events-none absolute rounded-md border-2 shadow-[0_0_0_9999px_rgb(0_0_0/0.4)] transition-colors',
              status === 'done' ? 'border-green-400' : 'border-white/90',
            )}
            style={{
              left: `${viewfinder.x * 100}%`,
              top: `${viewfinder.y * 100}%`,
              width: `${viewfinder.width * 100}%`,
              height: `${viewfinder.height * 100}%`,
            }}
          >
            {status === 'scanning' && (
              <div className="absolute inset-x-2 top-1/2 h-0.5 animate-pulse bg-red-500/80" />
            )}
          </div>
        )}

        {status === 'starting' && (
          <p className="absolute inset-0 grid place-items-center text-sm text-white">
            Starting camera…
          </p>
        )}

        {status === 'error' && (
          <div className="absolute inset-0 grid place-content-center justify-items-center gap-3 bg-black/80 p-4 text-center text-sm text-white">
            <p>{error}</p>
            {errorDetail !== null && (
              <p className="text-xs break-words opacity-60 select-text">
                {errorDetail}
              </p>
            )}
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setRestartKey((cur) => cur + 1)}
            >
              <RefreshCw />
              Try again
            </Button>
          </div>
        )}

        {status === 'scanning' && (
          <div className="absolute right-2 bottom-2 flex gap-2">
            {capabilities.torch === true && (
              <ScannerControl
                label={torchOn ? 'Turn torch off' : 'Turn torch on'}
                onClick={() => void toggleTorch()}
              >
                {torchOn ?
                  <FlashlightOff />
                : <Flashlight />}
              </ScannerControl>
            )}
            {canZoom && (
              <ScannerControl
                label={
                  zoom !== null && zoom > (capabilities.zoom?.min ?? 1) ?
                    'Zoom out'
                  : 'Zoom in'
                }
                onClick={() => void toggleZoom()}
              >
                {zoom !== null && zoom > (capabilities.zoom?.min ?? 1) ?
                  <ZoomOut />
                : <ZoomIn />}
              </ScannerControl>
            )}
            {cameras.length > 1 && (
              <ScannerControl label="Switch camera" onClick={switchCamera}>
                <SwitchCamera />
              </ScannerControl>
            )}
          </div>
        )}
      </div>

      <div className="flex items-start justify-between gap-2">
        {status !== 'error' && (
          <p className="text-xs text-muted-foreground">
            {qrCodeOnly ?
              'Hold the QR code inside the frame and tilt the camera until no reflection covers it.'
            : 'Hold the barcode inside the frame.'}{' '}
            If it stays blurry, move the camera a little further away or take a
            photo.
          </p>
        )}
        {status !== 'done' && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="ml-auto shrink-0"
            disabled={readingPhoto}
            onClick={() => photoInputRef.current?.click()}
          >
            <Camera />
            {readingPhoto ? 'Reading…' : 'Take photo'}
          </Button>
        )}
        {/* Opens the camera app, which focuses where browsers cannot. */}
        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          aria-label={`Photo of the ${codeName}`}
          onChange={(event) => {
            const photo = event.target.files?.[0]
            event.target.value = ''
            if (photo !== undefined) void readPhoto(photo)
          }}
        />
      </div>
      {photoMessage !== null && (
        <p role="status" className="text-xs text-red-400">
          {photoMessage}
        </p>
      )}
    </div>
  )
}

interface ScannerControlProps {
  label: string
  onClick: () => void
  children: React.ReactNode
}

const ScannerControl = (props: ScannerControlProps) => {
  const { label, onClick, children } = props

  return (
    <Button
      type="button"
      size="icon"
      variant="secondary"
      className="size-10 rounded-full bg-black/60 text-white hover:bg-black/80"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}

// Reads a still photo with the same passes as the preview frames.
const decodePhoto = async (
  decode: Decoder,
  photo: ImageBitmap,
  qrCodeOnly: boolean,
) => {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (context === null) return null

  let candidate: string | null = null
  for (const pass of qrCodeOnly ? QR_CODE_PASSES : DECODE_PASSES) {
    const scale = Math.min(
      1,
      PHOTO_MAX_SIZE / Math.max(photo.width, photo.height),
      pass.maxWidth / photo.width,
    )
    canvas.width = Math.max(1, Math.round(photo.width * scale))
    canvas.height = Math.max(1, Math.round(photo.height * scale))
    context.imageSmoothingQuality = 'high'
    context.drawImage(photo, 0, 0, canvas.width, canvas.height)
    const imageData = context.getImageData(0, 0, canvas.width, canvas.height)
    if (pass.enhance !== null) enhanceImage(imageData, pass.enhance)

    const result = await decode(imageData, qrCodeOnly)
    if (result === null) continue
    // A photo is a single frame, so two passes must agree on a 1D code.
    if (!needsConfirmation(result.format) || candidate === result.text) {
      return result.text
    }
    candidate = result.text
  }
  return null
}

// Maps the on-screen frame to video pixels, accounting for object-fit: cover.
const getDecodeRegion = (
  video: HTMLVideoElement,
  container: HTMLElement,
  viewfinder: typeof VIEWFINDER,
) => {
  const videoWidth = video.videoWidth
  const videoHeight = video.videoHeight
  const scale = Math.max(
    container.clientWidth / videoWidth,
    container.clientHeight / videoHeight,
  )
  const visibleWidth = container.clientWidth / scale
  const visibleHeight = container.clientHeight / scale
  const offsetX = (videoWidth - visibleWidth) / 2
  const offsetY = (videoHeight - visibleHeight) / 2

  const left = Math.max(0, viewfinder.x - DECODE_MARGIN)
  const top = Math.max(0, viewfinder.y - DECODE_MARGIN)
  const right = Math.min(1, viewfinder.x + viewfinder.width + DECODE_MARGIN)
  const bottom = Math.min(1, viewfinder.y + viewfinder.height + DECODE_MARGIN)

  return {
    x: Math.round(offsetX + left * visibleWidth),
    y: Math.round(offsetY + top * visibleHeight),
    width: Math.max(1, Math.round((right - left) * visibleWidth)),
    height: Math.max(1, Math.round((bottom - top) * visibleHeight)),
  }
}
