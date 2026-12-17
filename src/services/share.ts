export const extOf = (mime: string) => (mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png')

export function saveBlob(blob: Blob, name: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name
  document.body.appendChild(a); a.click(); a.remove(); window.setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

const probe = () => new File([new Uint8Array(1)], 'x.png', { type: 'image/png' })
/** Whether the device has a share sheet that takes pictures (phones and some desktops). */
export const canShareFiles = () => typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [probe()] })

/** Opens the system share sheet with the picture. Returns false when it could not; closing the sheet is not an error. */
export async function shareImage(blob: Blob, name: string): Promise<boolean> {
  const files = [new File([blob], name, { type: blob.type || 'image/png' })]
  if (!navigator.canShare?.({ files })) return false
  try { await navigator.share({ files }); return true } catch (e) { return e instanceof DOMException && e.name === 'AbortError' }
}
