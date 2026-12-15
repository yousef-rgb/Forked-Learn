/**
 * The auto-continue loop as a small engine with injected dependencies (network, sleeping, display), so it runs the same in the browser
 * and in the tests with a mocked backend. It never touches React, fetch or the DOM and it never throws: it always returns the final
 * text of the message and the final BuildView. The first round is the user's own request and has already happened when the engine starts
 * (`seed`); for a manual "continue" the engine sends first (`sendFirst`).
 */
import {
  BUILD_LIMITS, backoffMs, composeRounds, continueMessage, decideNext, doneFiles, isRetryable, mergedProjectOf, newDoneCount, nextStalls, projectNameOf, summarizeProject,
  type BuildOutcome, type BuildView, type ProjectStatusEvent,
} from './autoContinue'

export interface RoundResult { text: string; event?: ProjectStatusEvent | null }
export interface SendRequest {
  round: number; attempt: number; signal: AbortSignal
  /** the words of the hidden continue turn */ message: string
  /** call for every piece of text as it arrives (also once with the whole text for a backend that does not stream) */ onDelta: (chunk: string) => void
}
export interface LoopDeps {
  /** One request. Rejects with an object that has a string `code` ('aborted', 'network', 'rate', 'server', …). */
  send: (req: SendRequest) => Promise<RoundResult>
  /** Waits `ms`; resolves false when the signal aborted first, true when the time passed. */
  sleep: (ms: number, signal: AbortSignal) => Promise<boolean>
  /** Milliseconds to wait before the next chat request so the per-minute limit is respected. */
  rateWaitMs: () => number
  random?: () => number
  onState: (v: BuildView) => void
  /** A request is about to start; `base` is the text of everything committed so far (what the live text is appended to). */
  onRoundStart: (info: { base: string; round: number }) => void
  onDelta: (chunk: string) => void
  /** A request ended (done, failed or aborted). `display` = every committed round, closed and without closing remarks: what the message shows between rounds. */
  onRoundEnd: (display: string) => void
}
export interface LoopInput {
  /** the message text so far: the first round's answer, or an existing message when the user presses "continue" */ seed: string
  seedEvent?: ProjectStatusEvent | null
  /** true = send a request before deciding anything (manual continue) */ sendFirst?: boolean
  signal: AbortSignal
  maxRounds?: number
}
export interface LoopResult { text: string; view: BuildView }

const codeOf = (e: unknown): string => (e && typeof e === 'object' && typeof (e as { code?: unknown }).code === 'string' ? (e as { code: string }).code : 'server')

export async function runBuildLoop(input: LoopInput, deps: LoopDeps): Promise<LoopResult> {
  const maxRounds = input.maxRounds ?? BUILD_LIMITS.maxRounds
  const signal = input.signal
  const rounds: string[] = [input.seed]
  const name = projectNameOf(input.seed)
  let finished = input.sendFirst ? 0 : 1 // rounds that have ended
  let event: ProjectStatusEvent | null = input.seedEvent ?? null
  let stalls = 0
  let prevDone: Set<string> | null = null
  let ranRound = false
  let missing: string[] = []

  const text = () => composeRounds(rounds, name, { final: true, seal: true })
  const display = () => composeRounds(rounds, name, { final: false })
  const view = (v: Partial<BuildView> & Pick<BuildView, 'phase'>): BuildView => ({ round: finished, maxRounds, missing, ...v })
  const end = (outcome: BuildOutcome, reason?: string): LoopResult => {
    const final = text()
    const project = mergedProjectOf(final, name)
    if (project) missing = summarizeProject(project, false, event?.status === 'incomplete' ? event.missing : []).missing
    const v = view({ phase: 'done', outcome, reason })
    deps.onState(v)
    return { text: final, view: v }
  }
  const wait = async (ms: number) => ms <= 0 ? !signal.aborted : deps.sleep(ms, signal)

  for (;;) {
    // 1. where are we?
    const project = mergedProjectOf(text(), name)
    const done = doneFiles(project)
    if (ranRound && prevDone) stalls = nextStalls(stalls, newDoneCount(prevDone, done))
    prevDone = done
    missing = project ? summarizeProject(project, false, event?.missing).missing : (event?.missing ?? [])
    if (signal.aborted) return end('stopped')

    // 2. continue? (a manual continue sends first, without deciding)
    let gap = 0
    if (ranRound || !input.sendFirst) {
      const d = decideNext({ round: finished, maxRounds, stalls, event, missing })
      if (d.kind === 'complete') return end('complete')
      if (d.kind === 'failed') return end('failed', d.reason)
      if (d.kind === 'stalled') return end('stalled', d.reason)
      if (d.kind === 'limit') return end('limit')
      gap = d.waitMs
    }

    // 3. pause between rounds
    deps.onState(view({ phase: 'waiting', round: finished + 1 }))
    if (!(await wait(Math.max(gap, deps.rateWaitMs())))) return end('stopped')

    // 4. one round, up to maxTries requests
    const round = finished + 1
    const message = continueMessage(name ?? 'Project', missing)
    let result: RoundResult | null = null
    let lastCode = 'server'
    for (let attempt = 1; attempt <= BUILD_LIMITS.maxTries; attempt++) {
      const slot = deps.rateWaitMs()
      if (slot > 0) { deps.onState(view({ phase: 'waiting', round })); if (!(await wait(slot))) return end('stopped') }
      deps.onState(view({ phase: 'running', round, retry: attempt > 1 ? { attempt, of: BUILD_LIMITS.maxTries } : undefined }))
      deps.onRoundStart({ base: composeRounds(rounds, name, { final: false }), round })
      let got = ''
      try {
        result = await deps.send({ round, attempt, signal, message, onDelta: (c) => { got += c; deps.onDelta(c) } })
        break
      } catch (e) {
        const code = codeOf(e)
        if (got.trim()) rounds.push(got) // what arrived before the failure is kept: its finished files count
        deps.onRoundEnd(display())
        if (code === 'aborted' || signal.aborted) { finished = round; return end('stopped') }
        lastCode = code
        if (!isRetryable(code) || attempt >= BUILD_LIMITS.maxTries) { finished = round; return end('failed', code) }
        deps.onState(view({ phase: 'waiting', round, retry: { attempt: attempt + 1, of: BUILD_LIMITS.maxTries } }))
        if (!(await wait(backoffMs(attempt, code, deps.random)))) return end('stopped')
      }
    }
    if (!result) { finished = round; return end('failed', lastCode) }
    rounds.push(result.text)
    event = result.event ?? null
    finished = round
    ranRound = true
    deps.onRoundEnd(display())
    if (signal.aborted) return end('stopped')
  }
}
