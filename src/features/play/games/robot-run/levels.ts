import type { GridLevel } from '../../engine/grid'

/** Robot Run: movement → obstacles → energy and resources → loops, conditions and optimisation. Energy: move 1, Collect 1, turn free. */
export const RR_LEVELS: GridLevel[] = [
  {
    id: 1, title: 'Boot Up', goal: 'Drive the robot to the charging dock.',
    intro: 'Every move costs 1 energy. Watch the battery bar: when it hits zero the robot stops.',
    map: ['......', 'S....G', '......'], dir: 1, allow: ['F', 'L', 'R'], conds: [], slots: null, energy: 6, par: 5,
    hints: ['Count the squares to the dock.', 'Five squares, five moves, and you have 6 energy.', 'Move forward five times.'],
    explain: 'Each move used one unit of energy. Planning the route also means planning the energy.',
  },
  {
    id: 2, title: 'Corner Case', goal: 'Reach the dock around the obstacle.',
    intro: 'Grey blocks are obstacles. Driving into one crashes the robot.',
    map: ['S...#', '###.#', '###G#'], dir: 1, allow: ['F', 'L', 'R'], conds: [], slots: null, energy: 6, par: 6,
    hints: ['The only way is along the top, then down.', 'Turn right at the end of the top row.', 'Three moves, turn right, two moves.'],
    explain: 'Turning is free, moving is not. A turn at the right time is the cheapest command you have.',
  },
  {
    id: 3, title: 'First Crystal', goal: 'Collect the crystal, then dock.',
    intro: 'Collect picks up the crystal under the robot. It costs 1 energy, so only use it on a crystal.',
    map: ['#####', 'S.c.G', '#####'], dir: 1, allow: ['F', 'L', 'R', 'C'], conds: [], slots: null, energy: 6, par: 5,
    hints: ['Stop on the crystal square before you collect.', 'Two moves bring you onto the crystal.', 'Move, move, collect, move, move.'],
    explain: 'Driving over a crystal is not enough. The robot has to stop and use Collect.',
  },
  {
    id: 4, title: 'Detour', goal: 'Collect the crystal and get around the obstacles.',
    intro: 'Plan a route that visits the crystal and still reaches the dock before the energy runs out.',
    map: ['S.#.G', '..#..', '...c.'], dir: 1, allow: ['F', 'L', 'R', 'C'], conds: [], slots: null, energy: 10, par: 13,
    hints: ['The wall in the middle splits the map. Go around its bottom.', 'After collecting, go back up on the right side.', 'Down, right, collect, up, then right to the dock.'],
    explain: 'The shortest route to the dock skips the crystal. Visiting it costs a detour, so the energy budget matters.',
  },
  {
    id: 5, title: 'Low Power', goal: 'Collect both crystals. You will need the battery.',
    intro: 'A battery recharges the robot when it drives over it (+4 energy, once). Here the straight route runs out of energy.',
    map: ['S.c.c.G', '#B#####'], dir: 1, allow: ['F', 'L', 'R', 'C'], conds: [], slots: null, energy: 6, batteryGain: 4, par: 14,
    hints: ['Count the energy for the straight route: it is too much.', 'The battery is just below the second square. Take a short detour to it, then come back.', 'Move, down, battery, turn around (two turns), up, then continue along the top.'],
    explain: 'Resources are a budget. A small detour that gains energy can be cheaper than going without.',
  },
  {
    id: 6, title: 'Power Ring', goal: 'Collect all three crystals and dock. Manage your energy.',
    intro: 'Longer route, three crystals, one battery on the way. Track the energy bar as you build.',
    map: ['S.c.B', '####.', '####c', '####.', 'G.c..'], dir: 1, allow: ['F', 'L', 'R', 'C'], conds: [], slots: null, energy: 10, batteryGain: 6, par: 17,
    hints: ['The route goes around the ring: right, down, left.', 'Each side is the same: two moves, collect, two moves, turn.', 'Do not skip the battery in the top-right corner; you need it.'],
    explain: 'Each side of the ring looks the same. Next level you will let a loop do the repeating for you.',
  },
  {
    id: 7, title: 'Loop Circuit', goal: 'Collect every crystal on the stairs with at most 8 blocks.',
    intro: 'Repeat runs commands several times. The stairs are one pattern, repeated. Careful: the energy budget is exact.',
    map: ['Sc###', '#cc##', '##cc#', '###cc', '####G'], dir: 1, allow: ['F', 'L', 'R', 'C', 'REP'], conds: [], slots: 8, energy: 16, par: 7,
    hints: ['One stair step is: move, collect, turn, move, collect, turn the other way.', 'There are four steps, so repeat the pattern 4 times.', 'Repeat 4: move, collect, turn right, move, collect, turn left.'],
    explain: 'One stair step, repeated four times. Notice the last step wastes one collect on an empty square; with exact energy that is the price of a short program.',
  },
  {
    id: 8, title: 'Smart Charge', goal: 'Collect all the crystals with only 5 blocks and 12 energy.',
    intro: 'Collect costs energy even if there is nothing to pick up. Use If with "item here" so the robot only collects when it should.',
    map: ['##########', 'S.c..c.c.G'], dir: 1, allow: ['F', 'L', 'R', 'C', 'REP', 'IF', 'WHILE'], conds: ['item', 'clear', 'notgoal'], slots: 5, energy: 12, par: 4,
    hints: ['Collecting on every square wastes too much energy.', 'Check if there is a crystal here. Only then collect.', 'While not on the dock: if item here, collect. Then move forward.'],
    explain: 'The robot senses before it acts. Collect only where there is something to collect, and a short program handles any corridor.',
  },
]
