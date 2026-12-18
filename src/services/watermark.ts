/**
 * The Forked logo, stamped in the bottom corner of a finished picture. It is drawn from the same shapes as
 * public/icons/icon.svg (a pixel-art F on the brand blue), so it stays sharp at any size and needs no file to load.
 * The studio adds it to downloads and shares only; the editing canvas and the saved preview stay clean.
 */
const BLUE = '#015FFF'
const WHITE = '#FFFFFF'
const LIGHT = '#8CB6FF'

/** The mark's side as a share of the shorter side of the picture, and the gap to the edges as a share of the mark. */
export const MARK_SHARE = 0.075
const MARK_MIN = 48
const GAP = 0.4

export function drawWatermark(ctx: CanvasRenderingContext2D, W: number, H: number, opacity = 0.92) {
  const S = Math.round(Math.max(MARK_MIN, Math.min(W, H) * MARK_SHARE)), m = Math.round(S * GAP)
  ctx.save()
  ctx.globalAlpha *= opacity
  // A soft shadow keeps the blue square readable on blue pictures. (Shadow sizes are in canvas pixels, not affected by the scale below.)
  ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = S * 0.08; ctx.shadowOffsetY = S * 0.03
  ctx.translate(W - m - S, H - m - S)
  ctx.scale(S / 1024, S / 1024)
  ctx.fillStyle = BLUE
  ctx.beginPath()
  if (ctx.roundRect) ctx.roundRect(0, 0, 1024, 1024, 200); else ctx.rect(0, 0, 1024, 1024)
  ctx.fill()
  ctx.shadowColor = 'transparent'
  // The F, in the icon's own units: 26.667 px per unit, centred in the square.
  ctx.translate(285.33, 232); ctx.scale(26.66667, 26.66667); ctx.translate(1, 1)
  ctx.fillStyle = WHITE
  ctx.fill(new Path2D('M0 0H10V3H3V17H0Z'))
  ctx.fillRect(11, -1, 5, 5); ctx.fillRect(-1, 15, 5, 5)
  ctx.fillStyle = LIGHT
  ctx.fillRect(4, 11, 3, 3); ctx.fillRect(6, 9, 3, 3); ctx.fillRect(8, 7, 2, 3); ctx.fillRect(11, 6, 5, 5)
  ctx.restore()
}
