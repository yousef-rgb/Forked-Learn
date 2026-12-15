import '../../../styles/codeverse.css'

export type CaseState = 'idle' | 'pass' | 'fail'
type T = (key: string, vars?: Record<string, string | number>) => string

/**
 * The visible consequence of the student's code in the two code games. One lamp per test case: it only lights when THAT case really passed
 * (the verdict comes from running the program), so a partly right program shows exactly which parts of the system are still down.
 * Code Breaker: reactor cells in a station corridor. Bug Hunter: the malfunctioning city block, restored in a sweep once everything passes.
 */
export function SystemPanel({ kind, cases, t }: { kind: 'station' | 'city'; cases: CaseState[]; t: T }) {
  const n = cases.length, ok = cases.filter((c) => c === 'pass').length, tested = cases.some((c) => c !== 'idle')
  const restored = tested && ok === n
  const step = 300 / Math.max(n, 1)
  const caption = !tested
    ? (kind === 'station' ? t('The reactor is offline. Check your mission to send your program to it.') : t('The block is malfunctioning. Fix the code, then check your fix to test the repair.'))
    : restored ? (kind === 'station' ? t('Reactor online: all {n} cells are running.', { n }) : t('System restored: all {n} checks pass.', { n }))
      : (kind === 'station' ? t('{ok} of {n} reactor cells online. The red ones still need your code.', { ok, n }) : t('{ok} of {n} checks pass. The red ones are still broken.', { ok, n }))
  return (
    <figure className="cv-sys" aria-label={t('System status')} style={{ margin: 0 }}>
      <svg className="cv-sys__svg" viewBox="0 0 360 120" role="img" aria-label={caption}>
        <rect width="360" height="120" fill="#0b1220" />
        {kind === 'station'
          ? <>
              <rect x="10" y="62" width="340" height="30" fill="#121c38" stroke="#26335c" strokeWidth="2" />
              {Array.from({ length: 11 }, (_, i) => <rect key={i} x={20 + i * 30} y="74" width="14" height="4" fill="#26335c" />)}
              <circle cx="180" cy="26" r={restored ? 20 : 12} fill={restored ? '#35d0ff' : '#26335c'} opacity={restored ? 0.35 : 0.5} className="cv-lamp" />
            </>
          : <>
              {[0, 1, 2, 3, 4, 5, 6].map((i) => <rect key={i} x={14 + i * 48} y={50 - ((i * 13) % 26)} width="34" height={70 - 0 + ((i * 13) % 26) - 20} fill={restored ? '#1f3e86' : '#3a1d27'} stroke="#26335c" strokeWidth="2" className="cv-lamp" />)}
              <rect x="0" y="100" width="360" height="20" fill="#121c38" />
            </>}
        {cases.map((c, i) => {
          const x = 30 + step / 2 - 15 + i * step
          const fill = c === 'pass' ? '#4cc779' : c === 'fail' ? '#ff5c4d' : '#33415f'
          return (
            <g key={i} transform={`translate(${x} ${kind === 'station' ? 66 : 82})`}>
              <rect width="30" height="22" fill="#0b1220" stroke={c === 'idle' ? '#3a4a7e' : fill} strokeWidth="3" />
              <rect x="6" y="5" width="18" height="12" fill={fill} className={`cv-lamp ${c === 'fail' ? 'cv-blink' : ''}`} style={restored ? { transitionDelay: `${i * 90}ms` } : undefined} />
            </g>
          )
        })}
      </svg>
      <figcaption className="cv-sys__cap" role="status">{caption}</figcaption>
    </figure>
  )
}
