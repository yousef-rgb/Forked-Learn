import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useReducedMotion } from 'framer-motion'
import { List, Map as MapIcon, Play } from 'lucide-react'
import '../../../styles/codeverse.css'
import { useI18n } from '../../../i18n'
import { useAuth } from '../../../store/auth'
import { useGame } from '../../../store/game'
import { ButtonLink, Button, PixelIcon } from '../../../components/ui'
import { nextLevel } from '../engine/progress'
import { usePlay } from '../store/PlayProvider'
import { DailyCard } from '../components/DailyCard'
import { REGION_IDS, type RegionId } from '../mission/types'
import { WorldMap, type View } from '../world/WorldMap'
import { RegionPanel } from '../world/RegionPanel'
import { RegionList } from '../world/RegionList'
import { Passport } from '../world/Passport'
import type { Selection } from '../world/WorldScene'
import { REGIONS, SHARDS, beaconById, currentRegion, dailyRegion } from '../world/regions'
import { useWorldLocal } from '../world/useWorldLocal'

const isRegion = (v: string | null): v is RegionId => !!v && (REGION_IDS as readonly string[]).includes(v)

/** FORKED ARCADE: the Codeverse, an explorable world whose islands are the four games. Region states come from the server progress summary. */
export default function PlayWorld() {
  const { t } = useI18n()
  const { user } = useAuth()
  const { summary, xp, level } = usePlay()
  const learning = useGame().xp
  const reduce = useReducedMotion()
  const [local, update] = useWorldLocal()
  const [params, setParams] = useSearchParams()
  const [selected, setSelected] = useState<Selection>(() => { const r = params.get('region'); return isRegion(r) ? { kind: 'region', id: r } : local.view?.region ? { kind: 'region', id: local.view.region } : null })
  const [list, setList] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const selectedRef = useRef(selected)
  const panelRef = useRef<HTMLDivElement>(null)
  const [initialView] = useState<View | null>(() => (local.view ? { cx: local.view.cx, cy: local.view.cy, zoom: local.view.zoom } : null))

  useEffect(() => { selectedRef.current = selected }, [selected])
  useEffect(() => { if (!note) return; const id = window.setTimeout(() => setNote(null), 2600); return () => window.clearTimeout(id) }, [note])

  const collected = useMemo(() => new Set(local.shards), [local.shards])
  const beacon = beaconById(local.beacon, local.shards.length)
  const playerRegion = currentRegion(summary)
  const daily = useMemo(() => dailyRegion(), [])
  const cont = REGIONS[playerRegion]

  const onSelect = useCallback((s: Selection) => {
    setSelected(s)
    if (s) window.setTimeout(() => panelRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' }), 60)
    setParams((p) => { if (!p.has('region')) return p; const n = new URLSearchParams(p); n.delete('region'); return n }, { replace: true })
  }, [reduce, setParams])
  const onClose = useCallback(() => { setSelected(null); document.querySelector<HTMLElement>('.cv-host')?.focus() }, [])
  const onCollect = useCallback((id: string) => {
    const shard = SHARDS.find((s) => s.id === id)
    if (!shard) return
    update((w) => (w.shards.includes(id) ? w : { ...w, shards: [...w.shards, id] }))
    setNote(t('Shard collected: {name}', { name: t(shard.name) }))
  }, [update, t])
  const onView = useCallback((v: View) => update((w) => ({ ...w, view: { region: selectedRef.current?.kind === 'region' ? selectedRef.current.id : null, ...v } })), [update])
  const onBeacon = useCallback((id: string) => update((w) => ({ ...w, beacon: id })), [update])

  const toggle = (
    <button type="button" className="cv-btn" aria-pressed={list} onClick={() => setList((v) => !v)}>{list ? <MapIcon size={18} /> : <List size={18} />} {list ? t('Show the map') : t('List view')}</button>
  )

  return (
    <div className="page">
      <header className="pl-hero pcard pcard--pad">
        <div className="pl-hero__copy">
          <span className="eyebrow"><PixelIcon name="rocket" size={28} /> FORKED ARCADE</span>
          <h1 className="page__title">{t('Explore. Experiment. Engineer.')}</h1>
          <p className="muted">{t('Four regions, one world. Pick an island, solve its missions and watch it come to life as you learn.')}</p>
          <div className="row" style={{ flexWrap: 'wrap' }}>
            <ButtonLink to={`/app/play/${cont.game}/${nextLevel(summary, cont.game)}`} variant="primary" size="lg" icon={<Play size={18} />}>{t('Continue in {name}', { name: t(cont.name) })}</ButtonLink>
            {list && <Button size="lg" onClick={() => setList(false)} icon={<MapIcon size={18} />}>{t('Show the map')}</Button>}
            {!list && <Button size="lg" onClick={() => setList(true)} icon={<List size={18} />}>{t('List view')}</Button>}
          </div>
        </div>
      </header>

      <div className={`cv-world ${selected ? 'has-panel' : ''}`}>
        <div>
          {list
            ? <RegionList summary={summary} collected={collected} t={t} onSelect={(s) => { setSelected(s) }} onCollect={onCollect} />
            : <WorldMap summary={summary} selected={selected} collected={collected} beacon={beacon} playerRegion={playerRegion} daily={daily} t={t} onSelect={onSelect} onCollect={onCollect} initialView={initialView} onView={onView} note={note} toolbar={toggle} />}
        </div>
        {selected && <div ref={panelRef}><RegionPanel summary={summary} selection={selected} collected={collected} daily={daily} t={t} onClose={onClose} onCollect={onCollect} /></div>}
      </div>
      {list && note && <p className="pl-note" role="status">{note}</p>}

      <Passport t={t} name={user?.name ?? t('Player')} summary={summary} level={level} playXp={xp} learningXp={learning} shards={local.shards.length} beacon={beacon} practiceDone={local.practice.length} onBeacon={onBeacon} />
      <DailyCard />
    </div>
  )
}
