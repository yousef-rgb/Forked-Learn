/** Lesson text uses only two inline marks: **bold** and `code`. Code stays left-to-right in Arabic and always uses the code font. */
export function RichText({ text }: { text: string }) {
  return (
    <>
      {String(text).split(/(\*\*.*?\*\*|`[^`]+`)/g).map((part, i) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) return <strong key={i}>{part.slice(2, -2)}</strong>
        if (part.startsWith('`') && part.endsWith('`') && part.length > 2) return <code className="mz-code" dir="ltr" key={i}>{part.slice(1, -1)}</code>
        return part
      })}
    </>
  )
}

/** The lesson JSON names languages loosely ("html", "javascript", "python"); the shared CodeBlock highlighter knows python / javascript / text. */
export const codeLang = (lang: string | undefined, fallback: 'python' | 'javascript'): 'python' | 'javascript' | 'text' => {
  const l = (lang ?? '').toLowerCase()
  if (l === 'python' || l === 'py') return 'python'
  if (l === 'javascript' || l === 'js') return 'javascript'
  if (l === 'text' || l === 'html' || l === 'css' || l === 'bash' || l === 'shell' || l === 'output') return 'text'
  return fallback
}
