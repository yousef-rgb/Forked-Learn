import { useCallback, useEffect, useRef, useState } from 'react'
import { useAuth } from '../../../store/auth'
import { loadWorld, saveWorld } from '../services/worldState'
import { EMPTY_LOCAL, type WorldLocal } from './regions'

/** Reads and writes the device-local world state of the signed-in account. Switching accounts swaps the state during render. */
export function useWorldLocal() {
  const { userId } = useAuth()
  const [state, setState] = useState<WorldLocal>(() => (userId ? loadWorld(userId) : EMPTY_LOCAL))
  const [owner, setOwner] = useState(userId)
  if (owner !== userId) { setOwner(userId); setState(userId ? loadWorld(userId) : EMPTY_LOCAL) }
  const ref = useRef(state)
  useEffect(() => { ref.current = state })
  const update = useCallback((fn: (w: WorldLocal) => WorldLocal) => {
    const next = fn(ref.current)
    ref.current = next
    setState(next)
    if (userId) saveWorld(userId, next)
  }, [userId])
  return [state, update] as const
}
