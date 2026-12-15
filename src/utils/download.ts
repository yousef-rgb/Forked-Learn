/** Saves a Blob to the user's device. */
export function downloadBlob(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = name
  document.body.appendChild(a); a.click(); a.remove()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

export const downloadText = (text: string, name: string) => downloadBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), name)

/** Downloads a file from a URL (blob: or signed https). Falls back to opening it when the browser blocks reading it. */
export async function downloadUrl(url: string, name: string) {
  try { downloadBlob(await (await fetch(url)).blob(), name) }
  catch { window.open(url, '_blank', 'noopener,noreferrer') }
}
