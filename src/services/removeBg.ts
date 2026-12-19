/**
 * Removes the background of a picture, entirely in the browser: nothing is uploaded.
 * Model: U²-Net-P (small, ~4.5 MB, Apache-2.0) run with onnxruntime-web (MIT). A better model can be used without changing code:
 * set VITE_BG_MODEL_URL to any U²-Net-compatible .onnx (320x320 input) on an origin that the Content-Security-Policy allows.
 * The runtime and the model are loaded on first use only, so the rest of the site does not pay for them.
 */
const SIDE = 320
const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225]
const MAX_INPUT = 1600
export const BG_MODEL_URL: string = (import.meta.env?.VITE_BG_MODEL_URL as string | undefined) || '/models/u2netp.onnx'

export type RemoveStage = 'runtime' | 'model' | 'run' | 'finish'

/** RGBA pixels (any size) → the planar, normalised float tensor data the model expects. Pure, so it can be tested without a browser. */
export function toTensor(rgba: Uint8ClampedArray, w: number, h: number): Float32Array {
  const n = w * h, out = new Float32Array(3 * n)
  let max = 1
  for (let i = 0; i < n; i++) { const m = Math.max(rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2]); if (m > max) max = m }
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) out[c * n + i] = (rgba[i * 4 + c] / max - MEAN[c]) / STD[c]
  return out
}

/** Raw model output → 0..1 mask. The model gives unbounded scores, so they are stretched to the range, then a soft curve cleans the edges. */
export function toMask(raw: ArrayLike<number>): Float32Array {
  let lo = Infinity, hi = -Infinity
  for (let i = 0; i < raw.length; i++) { const v = raw[i]; if (v < lo) lo = v; if (v > hi) hi = v }
  const span = hi - lo || 1
  const out = new Float32Array(raw.length)
  for (let i = 0; i < raw.length; i++) {
    const m = (raw[i] - lo) / span
    const t = Math.min(1, Math.max(0, (m - 0.12) / 0.76)) // below 12% is background, above 88% is subject
    out[i] = t * t * (3 - 2 * t)
  }
  return out
}

type Ort = typeof import('onnxruntime-web/wasm')
let session: Promise<{ ort: Ort; s: import('onnxruntime-web/wasm').InferenceSession }> | null = null

async function load(on?: (s: RemoveStage) => void) {
  if (!session) {
    session = (async () => {
      on?.('runtime')
      const ort = await import('onnxruntime-web/wasm')
      const [wasm, mjs] = await Promise.all([import('onnxruntime-web/ort-wasm-simd-threaded.wasm?url'), import('onnxruntime-web/ort-wasm-simd-threaded.mjs?url')])
      ort.env.wasm.wasmPaths = { wasm: wasm.default as string, mjs: mjs.default as string }
      ort.env.wasm.numThreads = 1 // no SharedArrayBuffer needed, so no special headers on the site
      ort.env.wasm.proxy = false
      on?.('model')
      const res = await fetch(BG_MODEL_URL)
      if (!res.ok) throw new Error('model')
      const s = await ort.InferenceSession.create(new Uint8Array(await res.arrayBuffer()), { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })
      return { ort, s }
    })()
    session.catch(() => { session = null }) // a failed load (offline) can be retried
  }
  return session
}

const canvasOf = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }

/** The picture with a transparent background. Throws an Error with a short code in `message` ('model' | 'run') when it cannot. */
export async function removeBackground(src: ImageBitmap, on?: (s: RemoveStage) => void): Promise<ImageBitmap> {
  const k = Math.min(1, MAX_INPUT / Math.max(src.width, src.height))
  const w = Math.max(1, Math.round(src.width * k)), h = Math.max(1, Math.round(src.height * k))
  const full = canvasOf(w, h), fctx = full.getContext('2d', { willReadFrequently: true })
  if (!fctx) throw new Error('run')
  fctx.drawImage(src, 0, 0, w, h)
  let rt
  try { rt = await load(on) } catch { throw new Error('model') }
  on?.('run')
  const small = canvasOf(SIDE, SIDE), sctx = small.getContext('2d', { willReadFrequently: true })!
  sctx.drawImage(full, 0, 0, SIDE, SIDE)
  const data = toTensor(sctx.getImageData(0, 0, SIDE, SIDE).data, SIDE, SIDE)
  let mask: Float32Array
  try {
    const out = await rt.s.run({ [rt.s.inputNames[0]]: new rt.ort.Tensor('float32', data, [1, 3, SIDE, SIDE]) })
    mask = toMask(out[rt.s.outputNames[0]].data as Float32Array)
  } catch { throw new Error('run') }
  on?.('finish')
  // The mask becomes a small greyscale picture, which the browser scales up smoothly to the size of the photo.
  const mc = canvasOf(SIDE, SIDE), mctx = mc.getContext('2d')!
  const mi = mctx.createImageData(SIDE, SIDE)
  for (let i = 0; i < SIDE * SIDE; i++) { const v = Math.round(mask[i] * 255); mi.data[i * 4] = v; mi.data[i * 4 + 1] = v; mi.data[i * 4 + 2] = v; mi.data[i * 4 + 3] = 255 }
  mctx.putImageData(mi, 0, 0)
  const big = canvasOf(w, h), bctx = big.getContext('2d', { willReadFrequently: true })!
  bctx.imageSmoothingEnabled = true; bctx.imageSmoothingQuality = 'high'
  bctx.drawImage(mc, 0, 0, w, h)
  const alpha = bctx.getImageData(0, 0, w, h).data
  const px = fctx.getImageData(0, 0, w, h)
  for (let i = 0; i < w * h; i++) px.data[i * 4 + 3] = Math.round((px.data[i * 4 + 3] * alpha[i * 4]) / 255)
  fctx.putImageData(px, 0, 0)
  return createImageBitmap(full)
}
