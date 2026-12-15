import type { GridLevel } from '../../engine/grid'

/** Logic Quest: sequencing → obstacles → loops → conditions. Stars are collected by walking over them. */
export const LQ_LEVELS: GridLevel[] = [
  {
    id: 1, title: 'Wake Up', goal: 'Walk the hero to the flag.',
    intro: 'Tap a command to add it to your program, then press Run. The hero follows your commands one by one, in order.',
    map: ['.....', 'S...G', '.....'], dir: 1, allow: ['F', 'L', 'R'], conds: [], slots: null, par: 4,
    hints: ['The hero starts facing right. How many steps to the flag?', 'Count the squares between the hero and the flag, not counting the hero\'s own square.', 'You need the same command four times.'],
    explain: 'A program is a list of instructions that run top to bottom. Four "Move forward" commands carried the hero four squares.',
  },
  {
    id: 2, title: 'Take a Turn', goal: 'Follow the path around the corner.',
    intro: 'Turn left and Turn right rotate the hero without moving it. Moving always goes the way the hero is facing.',
    map: ['S....', '####.', '####G'], dir: 1, allow: ['F', 'L', 'R'], conds: [], slots: null, par: 7,
    hints: ['Walk to the end of the top path first.', 'At the end of the top row the hero must face down. Which way is that from facing right?', 'Four moves, one turn right, two moves.'],
    explain: 'Order matters: the turn has to happen at the right moment. Move, then turn, then move again.',
  },
  {
    id: 3, title: 'Star Collector', goal: 'Collect both stars, then reach the flag.',
    intro: 'Walk over a star to collect it. The flag only counts once every star is collected.',
    map: ['S.*...', '####.#', '###*.G'], dir: 1, allow: ['F', 'L', 'R'], conds: [], slots: null, par: 13,
    hints: ['The first star is on your way. The second one is a small detour.', 'After the second star you are facing the wrong way for the flag. Turn around with two turns.', 'Four moves, turn right, two moves, turn right, one move (star!), turn right twice, two moves.'],
    explain: 'Sometimes the shortest path misses something you need. Planning the whole route before you start saves failed runs.',
  },
  {
    id: 4, title: 'Lava Walk', goal: 'Collect the star and avoid the lava.',
    intro: 'Lava burns! Walls stop the hero. Walking into either one ends the run, so plan your path first.',
    map: ['S.~...', '#.~#.#', '#*...G'], dir: 1, allow: ['F', 'L', 'R'], conds: [], slots: 10, par: 9,
    hints: ['Do not walk straight along the top. Look for the gap in the wall after one step.', 'Go down the narrow path to the star, then turn towards the flag.', 'One move, turn right, two moves (star!), turn left, four moves.'],
    explain: 'Avoiding obstacles means reading the whole map before you act. The program is the plan.',
  },
  {
    id: 5, title: 'Say It Again', goal: 'Reach the flag using only 3 blocks.',
    intro: 'Repeat runs the commands inside it several times. Tap Repeat, then tap commands to put them inside it. Change the number with + and −.',
    map: ['#########', 'S.*.*.*.G', '#########'], dir: 1, allow: ['F', 'L', 'R', 'REP'], conds: [], slots: 3, par: 3,
    hints: ['You only have 3 blocks, so you cannot write one move per square.', 'The same pattern repeats along the whole corridor. Which two commands make one pattern?', 'Repeat 4 times: move, move.'],
    explain: 'A loop says "do this N times" once instead of writing it N times. Fewer blocks, same walk.',
  },
  {
    id: 6, title: 'Square Dance', goal: 'Go around the square collecting the stars, then step onto the flag.',
    intro: 'Loops can repeat turns too. Look for a pattern that repeats for each side of the square.',
    map: ['S..*', 'G##.', '.##.', '*..*'], dir: 1, allow: ['F', 'L', 'R', 'REP'], conds: [], slots: 8, par: 7,
    hints: ['Each side of the square is the same: walk, then turn right.', 'Three sides need three repeats. Each side is three moves long.', 'Repeat 3 times: move, move, move, turn right. Then two more moves to the flag.'],
    explain: 'The path around a square is "move, move, move, turn" three times. Spotting the repeating part is the key skill.',
  },
  {
    id: 7, title: 'Look Ahead', goal: 'Reach the flag with 5 blocks, without counting squares.',
    intro: 'While repeats as long as its condition is true. "Path ahead is clear" is true until the hero is about to hit a wall or the edge.',
    map: ['S..*..', '#####.', '#####*', '#####.', '#####G'], dir: 1, allow: ['F', 'L', 'R', 'WHILE'], conds: ['clear', 'wall'], slots: 5, par: 5,
    hints: ['You are not allowed to count squares: use the condition instead.', 'Keep moving while the path ahead is clear. When it stops being clear, turn.', 'While clear: move. Turn right. While clear: move.'],
    explain: 'A While loop reacts to the world instead of a fixed number. The same program works for any corridor length.',
  },
  {
    id: 8, title: 'Smart Spiral', goal: 'Run the spiral with a 4-block program.',
    intro: 'If / else chooses between two paths. "Not on the flag" stays true until the hero reaches the flag. Combine While with If.',
    map: ['S...*', '####.', 'G###.', '.###.', '*...*'], dir: 1, allow: ['F', 'L', 'R', 'REP', 'IF', 'WHILE'], conds: ['clear', 'wall', 'notgoal'], slots: 4, par: 4,
    hints: ['The path always turns right when it hits a wall. Can the hero decide that by itself?', 'Repeat the decision until the hero is on the flag.', 'While not on the flag: if the path ahead is clear, move forward, else turn right.'],
    explain: 'One decision, repeated: "if I can go forward, go; otherwise turn". That tiny rule solves the whole spiral.',
  },
]
