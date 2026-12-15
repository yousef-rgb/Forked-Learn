import { Star } from 'lucide-react'
export function Stars({ value, max = 3, label }: { value: number; max?: number; label: string }) {
  return (
    <span className="pl-stars" role="img" aria-label={label}>
      {Array.from({ length: max }, (_, i) => <Star key={i} size={22} className={i < value ? 'is-on' : ''} fill={i < value ? 'currentColor' : 'none'} />)}
    </span>
  )
}
