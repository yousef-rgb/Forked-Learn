/**
 * Python side of the sandbox, run once after Pyodide boots (and by the tests, with a plain python3).
 *  - input() reads from the lines given for the run and does NOT print its prompt, so expected outputs stay simple
 *  - _play_run compiles with the file name "<exec>", so syntax errors and tracebacks report the student's own line numbers
 *  - errors come back as one short line:  NameError: name 'x' is not defined (line 4)
 */
export const PY_BOOT = `
import builtins
_STDIN = []

def _set_stdin(lines):
    global _STDIN
    _STDIN = list(lines)

def _input(prompt=""):
    if not _STDIN:
        raise EOFError("the program asked for more input than was given")
    return _STDIN.pop(0)

builtins.input = _input

def _play_run(src):
    g = {"__name__": "__main__"}
    try:
        exec(compile(src, "<exec>", "exec"), g)
        return ""
    except SystemExit:
        return ""
    except SyntaxError as e:
        return "SyntaxError: " + str(e.msg) + (" (line " + str(e.lineno) + ")" if e.lineno else "")
    except BaseException as e:
        tb = e.__traceback__
        line = None
        while tb is not None:
            if tb.tb_frame.f_code.co_filename == "<exec>":
                line = tb.tb_lineno
            tb = tb.tb_next
        return type(e).__name__ + ": " + str(e) + (" (line " + str(line) + ")" if line else "")

# ───── Code-to-World: the "station" module ─────
# A program can only RECORD requests from a fixed list of approved commands (see runtime/world.ts). Nothing here touches the game:
# the host validates the recorded list and a pure simulation decides what the commands do. Readings are copies of a snapshot the
# host handed in, so changing them changes nothing. Mistakes raise clear errors that point at the student's own line.
import sys as _sys, types as _types, json as _json

class StationError(Exception):
    pass

_W = {"snap": {}, "ev": []}
_MAX_EVENTS = 200

def _set_world(s):
    _W["snap"] = _json.loads(s) if s else {}
    _W["ev"] = []

def _world_take():
    return _json.dumps(_W["ev"])

def _emit(ev):
    if len(_W["ev"]) >= _MAX_EVENTS:
        raise StationError("too many commands: the station accepts at most " + str(_MAX_EVENTS) + " per run")
    _W["ev"].append(ev)

def _copy(key, default):
    return _json.loads(_json.dumps(_W["snap"].get(key, default)))

def _whole(v, what):
    if isinstance(v, bool) or not isinstance(v, int):
        raise TypeError(what + " must be a whole number, not " + type(v).__name__)
    return v

def _known(key, ident, label):
    if ident not in [x["id"] for x in _W["snap"].get(key, [])]:
        raise StationError("there is no " + label + " " + str(ident))

def _activate_cell(cell_id):
    _whole(cell_id, "cell_id")
    _known("cells", cell_id, "cell")
    _emit({"k": "activateCell", "id": cell_id})

def _open_door(door_id):
    _whole(door_id, "door_id")
    _known("doors", door_id, "door")
    _emit({"k": "openDoor", "id": door_id})

def _send_message(text):
    if not isinstance(text, str):
        raise TypeError("text must be a string, not " + type(text).__name__)
    if len(text) > 80:
        raise ValueError("a message can have at most 80 characters")
    _emit({"k": "sendMessage", "text": text})

def _restock(item, qty):
    if not isinstance(item, str):
        raise TypeError("item must be a string, not " + type(item).__name__)
    _whole(qty, "qty")
    if item not in _W["snap"].get("minimum", {}):
        raise StationError("the station does not stock " + repr(item))
    if qty < 1 or qty > 99:
        raise ValueError("qty must be between 1 and 99")
    _emit({"k": "restock", "item": item, "qty": qty})

_station = _types.ModuleType("station")
_station.StationError = StationError
_station.cells = lambda: _copy("cells", [])
_station.doors = lambda: _copy("doors", [])
_station.readings = lambda: _copy("readings", [])
_station.stock = lambda: _copy("stock", {})
_station.minimum = lambda: _copy("minimum", {})
_station.activate_cell = _activate_cell
_station.open_door = _open_door
_station.send_message = _send_message
_station.restock = _restock
_sys.modules["station"] = _station
`
