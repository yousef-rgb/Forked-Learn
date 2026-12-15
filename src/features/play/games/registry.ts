import type { Mode } from '../engine/grid'
import type { CodeLevel } from '../engine/validate'
import type { GridLevel } from '../engine/grid'
import { GAME_ORDER, LEVELS_PER_GAME, type GameId } from '../config'
import { LQ_LEVELS } from './logic-quest/levels'
import { RR_LEVELS } from './robot-run/levels'
import { CB_LEVELS } from './code-breaker/levels'
import { BH_LEVELS } from './bug-hunter/levels'

export interface GameMeta {
  id: GameId
  title: string
  category: string
  difficulty: string
  blurb: string
  skills: string[]
  accent: 'blue' | 'green' | 'red' | 'yellow'
  kind: 'grid' | 'code'
  mode?: Mode
  /** how to play, shown on level 1 and in the pause menu */
  howTo: string[]
}

export const GAMES: Record<GameId, GameMeta> = {
  'logic-quest': {
    id: 'logic-quest', title: 'Logic Quest', category: 'Logical Thinking', difficulty: 'Beginner → Intermediate', accent: 'blue', kind: 'grid', mode: 'quest',
    blurb: 'Guide a hero through ruins by building programs from blocks: sequences, loops and decisions.',
    skills: ['Sequencing', 'Loops', 'Conditions'],
    howTo: ['Tap commands to add them to your program, then press Run.', 'Collect every star, avoid lava and walls, and reach the flag.', 'Some levels limit the number of blocks: loops and conditions make programs shorter.'],
  },
  'code-breaker': {
    id: 'code-breaker', title: 'Code Breaker', category: 'Real Programming · Python', difficulty: 'Beginner → Intermediate', accent: 'green', kind: 'code',
    blurb: 'Crack security missions by writing real Python. Your code runs in your browser and is checked against hidden tests.',
    skills: ['Variables', 'Conditions', 'Loops', 'Lists', 'Functions'],
    howTo: ['Read the mission, then write Python in the editor.', 'Run tries your code with a sample input. Check mission runs it against every test.', 'input() prompts are not printed, so only print() output counts.'],
  },
  'bug-hunter': {
    id: 'bug-hunter', title: 'Bug Hunter', category: 'Debugging · Python & JavaScript', difficulty: 'Beginner → Intermediate', accent: 'red', kind: 'code',
    blurb: 'Every case file contains a broken program. Read the error, find the bug, fix it, and prove it with a passing run.',
    skills: ['Syntax errors', 'Logic errors', 'Loops', 'Reading code'],
    howTo: ['Run the broken program first and read what it says.', 'The red line in the editor shows where the error was found.', 'Hints guide you towards the bug without giving the fix away.'],
  },
  'robot-run': {
    id: 'robot-run', title: 'Robot Run', category: 'Strategy & Programming', difficulty: 'Beginner → Intermediate', accent: 'yellow', kind: 'grid', mode: 'robot',
    blurb: 'Program a robot to collect crystals and reach the dock before its battery runs out. Plan efficient routes.',
    skills: ['Planning', 'Energy budgets', 'Optimisation'],
    howTo: ['Every move and every Collect costs 1 energy. Turning is free.', 'Stop on a crystal and use Collect to pick it up. Batteries recharge when you drive over them.', 'Shorter programs earn more stars.'],
  },
}

export const gridLevels = (g: GameId): GridLevel[] => (g === 'logic-quest' ? LQ_LEVELS : RR_LEVELS)
export const codeLevels = (g: GameId): CodeLevel[] => (g === 'code-breaker' ? CB_LEVELS : BH_LEVELS)
export const levelTitle = (g: GameId, n: number): string => (GAMES[g].kind === 'grid' ? gridLevels(g)[n - 1]?.title : codeLevels(g)[n - 1]?.title) ?? `Level ${n}`
export const isGameId = (v: string | undefined): v is GameId => !!v && (GAME_ORDER as readonly string[]).includes(v)
export const parseLevel = (v: string | undefined): number | null => { const n = Number(v); return Number.isInteger(n) && n >= 1 && n <= LEVELS_PER_GAME ? n : null }
