import { supabase } from '../lib/supabaseClient'

export interface Entry { userId: string; name: string; xp: number }
export interface Board { top: Entry[]; me: { xp: number; hidden: boolean; rank: number | null } | null }

/** The server caps the reported number at what the curriculum can pay (leaderboard_submit). Failures are silent: the board is a bonus. */
export async function submitXp(xp: number): Promise<void> {
  const { error } = await supabase.rpc('leaderboard_submit', { p_xp: Math.max(0, Math.floor(xp)) })
  if (error) console.error('Leaderboard update failed:', error.message)
}

export async function setHidden(hidden: boolean): Promise<boolean> {
  const { error } = await supabase.rpc('leaderboard_set_hidden', { p_hidden: hidden })
  return !error
}

export async function fetchBoard(userId: string): Promise<Board | null> {
  const top = await supabase.from('leaderboard').select('user_id, display_name, xp').eq('hidden', false).order('xp', { ascending: false }).limit(50)
  if (top.error) return null
  const mine = await supabase.from('leaderboard').select('xp, hidden').eq('user_id', userId).maybeSingle()
  let me: Board['me'] = null
  if (mine.data) {
    const ahead = await supabase.from('leaderboard').select('user_id', { count: 'exact', head: true }).eq('hidden', false).gt('xp', mine.data.xp)
    me = { xp: mine.data.xp, hidden: mine.data.hidden, rank: mine.data.hidden || ahead.error ? null : (ahead.count ?? 0) + 1 }
  }
  return { top: (top.data ?? []).map((r) => ({ userId: r.user_id as string, name: r.display_name as string, xp: r.xp as number })), me }
}
