import type { Lang } from '../engine/validate'

/** TEST-ONLY reference answers for the Station Ops missions (never imported by the app, so they are not shipped). One per language. */
export const STATION_SOLUTIONS: Record<string, Record<Lang, string>> = {
  'reactor-restart': {
    python: 'import station\nfor c in station.cells():\n    station.activate_cell(c["id"])\n',
    javascript: 'for (const c of station.cells()) {\n  station.activateCell(c.id);\n}\n',
  },
  'overload-guard': {
    python: 'import station\nfor c in station.cells():\n    if c["temp"] < 80:\n        station.activate_cell(c["id"])\n',
    javascript: 'for (const c of station.cells()) {\n  if (c.temp < 80) station.activateCell(c.id);\n}\n',
  },
  'airlock-control': {
    python: 'import station\n\ndef pressure_ok(door):\n    return abs(door["inside"] - door["outside"]) <= 2\n\nfor d in station.doors():\n    if pressure_ok(d):\n        station.open_door(d["id"])\n',
    javascript: 'function pressureOk(door) {\n  return Math.abs(door.inside - door.outside) <= 2;\n}\nfor (const d of station.doors()) {\n  if (pressureOk(d)) station.openDoor(d.id);\n}\n',
  },
  'sensor-sweep': {
    python: 'import station\nr = station.readings()\nstation.send_message("max:" + str(max(r)))\nstation.send_message("min:" + str(min(r)))\nstation.send_message("sum:" + str(sum(r)))\n',
    javascript: 'const r = station.readings();\nstation.sendMessage("max:" + Math.max(...r));\nstation.sendMessage("min:" + Math.min(...r));\nstation.sendMessage("sum:" + r.reduce((a, b) => a + b, 0));\n',
  },
  'supply-run': {
    python: 'import station\nhave = station.stock()\nneed = station.minimum()\nfor item in need:\n    if have[item] < need[item]:\n        station.restock(item, need[item] - have[item])\n',
    javascript: 'const have = station.stock();\nconst need = station.minimum();\nfor (const item of Object.keys(need)) {\n  if (have[item] < need[item]) station.restock(item, need[item] - have[item]);\n}\n',
  },
}
