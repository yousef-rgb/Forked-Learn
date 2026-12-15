"""turtle for Forked Learn.

Pyodide has no tkinter, so the standard `turtle` cannot run in the browser. This module has the same public API for the
commonly taught subset (movement, pen, colours, fill, circle, dot, stamp, write, screen settings). It does no drawing itself:
it records what the turtle did and, when the program ends, hands the list to the page, which animates it on a <canvas>.
Everything runs inside the Web Worker sandbox.
"""
import json
import math

import forked_bridge

_MAX_OPS = 120000


class TurtleGraphicsError(Exception):
    pass


Terminator = TurtleGraphicsError


class Vec2D(tuple):
    def __new__(cls, x, y):
        return tuple.__new__(cls, (x, y))

    def __add__(self, o):
        return Vec2D(self[0] + o[0], self[1] + o[1])

    def __sub__(self, o):
        return Vec2D(self[0] - o[0], self[1] - o[1])

    def __mul__(self, o):
        if isinstance(o, (int, float)):
            return Vec2D(self[0] * o, self[1] * o)
        return self[0] * o[0] + self[1] * o[1]

    __rmul__ = __mul__

    def __neg__(self):
        return Vec2D(-self[0], -self[1])

    def __abs__(self):
        return math.hypot(self[0], self[1])

    def rotate(self, angle):
        a = math.radians(angle)
        c, s = math.cos(a), math.sin(a)
        return Vec2D(self[0] * c - self[1] * s, self[0] * s + self[1] * c)


_SHAPES = ('classic', 'arrow', 'turtle', 'circle', 'square', 'triangle')


class _Screen:
    def __init__(self):
        self.reset_all()

    def reset_all(self):
        self.ops = []
        self.w, self.h = 800, 600
        self.bg = 'white'
        self.cmode = 1.0
        self.turtles = []
        self.ttl = 'Turtle'
        self.emitted = False

    # --- helpers shared by all turtles -------------------------------------------------
    def add(self, op):
        if len(self.ops) < _MAX_OPS:
            self.ops.append(op)

    def color(self, *args):
        """Turns the many colour spellings of turtle into one CSS colour string."""
        if len(args) == 1:
            a = args[0]
            if isinstance(a, (tuple, list)):
                args = tuple(a)
            else:
                if not isinstance(a, str):
                    raise TurtleGraphicsError('bad color arguments: %r' % (a,))
                return a if a else 'black'
        if len(args) == 3:
            r, g, b = args
            m = self.cmode
            for v in (r, g, b):
                if not 0 <= v <= m:
                    raise TurtleGraphicsError('bad color sequence: %r' % (args,))
            if m != 255:
                r, g, b = (int(round(v * 255 / m)) for v in (r, g, b))
            return 'rgb(%d,%d,%d)' % (int(r), int(g), int(b))
        raise TurtleGraphicsError('bad color arguments: %r' % (args,))

    # --- Screen API --------------------------------------------------------------------
    def bgcolor(self, *args):
        if not args:
            return self.bg
        self.bg = self.color(*args)
        self.add({'t': 'bg', 'c': self.bg})

    def title(self, s):
        self.ttl = str(s)

    def setup(self, width=0.5, height=0.75, startx=None, starty=None):
        self.w = int(width) if width > 1 else int(800 * width)
        self.h = int(height) if height > 1 else int(600 * height)

    def screensize(self, canvwidth=None, canvheight=None, bg=None):
        if canvwidth is None and canvheight is None:
            return (self.w, self.h)
        if canvwidth:
            self.w = int(canvwidth)
        if canvheight:
            self.h = int(canvheight)
        if bg:
            self.bgcolor(bg)

    def window_width(self):
        return self.w

    def window_height(self):
        return self.h

    def colormode(self, cmode=None):
        if cmode is None:
            return self.cmode
        if cmode not in (1, 1.0, 255):
            raise TurtleGraphicsError('colormode must be 1.0 or 255')
        self.cmode = 255 if cmode == 255 else 1.0

    def tracer(self, n=None, delay=None):
        return 1

    def delay(self, delay=None):
        return 10

    def update(self):
        pass

    def clear(self):
        self.add({'t': 'cl'})

    clearscreen = clear

    def reset(self):
        self.add({'t': 'cl'})
        for t in self.turtles:
            t._reset_state()

    resetscreen = reset

    def mainloop(self):
        pass

    done = mainloop

    def exitonclick(self):
        pass

    def bye(self):
        pass

    def listen(self, *a, **k):
        pass

    def onkey(self, *a, **k):
        pass

    onkeypress = onkeyrelease = onkey

    def onclick(self, *a, **k):
        pass

    onscreenclick = onclick

    def ontimer(self, *a, **k):
        pass

    def mode(self, mode=None):
        return 'standard'

    def textinput(self, title, prompt):
        return input(prompt)

    def numinput(self, title, prompt, default=None, minval=None, maxval=None):
        v = input(prompt)
        try:
            return float(v)
        except ValueError:
            return default

    def getcanvas(self):
        return None

    def turtles_list(self):
        return list(self.turtles)

    def register_shape(self, *a, **k):
        pass

    addshape = register_shape

    def shapes(self):
        return list(_SHAPES)

    def setworldcoordinates(self, *a):
        pass


_screen = _Screen()


def Screen():
    return _screen


class RawTurtle:
    _FULL = 360.0

    def __init__(self, canvas=None, shape='classic', undobuffersize=1000, visible=True):
        self._screen = _screen
        self._id = len(_screen.turtles)
        _screen.turtles.append(self)
        self._shape = shape if shape in _SHAPES else 'classic'
        self._visible = visible
        self._reset_state()

    def _reset_state(self):
        self._x = 0.0
        self._y = 0.0
        self._h = 0.0
        self._down = True
        self._pc = 'black'
        self._fc = 'black'
        self._size = 1
        self._speed = 3
        self._fill = None
        self._stretch = 1.0
        self._cursor()

    # --- internal recording ------------------------------------------------------------
    def _cursor(self):
        _screen.add({'t': 'u', 'i': self._id, 'x': self._x, 'y': self._y, 'h': self._h, 'v': self._visible,
                     'c': self._pc, 'f': self._fc, 's': self._shape, 'k': self._stretch})

    def _line(self, x2, y2):
        x1, y1 = self._x, self._y
        self._x, self._y = x2, y2
        if self._fill is not None:
            self._fill.append((x2, y2))
        if self._down:
            _screen.add({'t': 'l', 'i': self._id, 'a': x1, 'b': y1, 'x': x2, 'y': y2, 'h': self._h, 'v': self._visible,
                         'c': self._pc, 'w': self._size, 'f': self._fc, 's': self._shape, 'k': self._stretch})
        else:
            self._cursor()

    # --- movement ----------------------------------------------------------------------
    def forward(self, distance):
        a = math.radians(self._h)
        self._line(self._x + distance * math.cos(a), self._y + distance * math.sin(a))

    fd = forward

    def back(self, distance):
        self.forward(-distance)

    backward = bk = back

    def left(self, angle):
        self._h = (self._h + angle) % self._FULL
        self._cursor()

    lt = left

    def right(self, angle):
        self.left(-angle)

    rt = right

    def goto(self, x, y=None):
        if y is None:
            x, y = x
        self._line(float(x), float(y))

    setpos = setposition = goto

    def setx(self, x):
        self._line(float(x), self._y)

    def sety(self, y):
        self._line(self._x, float(y))

    def setheading(self, to_angle):
        self._h = float(to_angle) % self._FULL
        self._cursor()

    seth = setheading

    def home(self):
        self.goto(0, 0)
        self.setheading(0)

    def circle(self, radius, extent=None, steps=None):
        if extent is None:
            extent = self._FULL
        frac = abs(extent) / self._FULL
        if steps is None:
            steps = 1 + int(min(11 + abs(radius) / 6.0, 59.0) * frac)
        w = 1.0 * extent / steps
        w2 = 0.5 * w
        length = 2.0 * radius * math.sin(math.radians(w2))
        if radius < 0:
            length, w, w2 = -length, -w, -w2
        self.left(w2)
        for _ in range(steps):
            self.forward(length)
            self.left(w)
        self.right(w2)

    def dot(self, size=None, *color):
        if size is None:
            size = max(self._size + 4, 2 * self._size)
        c = _screen.color(*color) if color else self._pc
        _screen.add({'t': 'd', 'x': self._x, 'y': self._y, 'r': size / 2.0, 'c': c})

    def stamp(self):
        _screen.add({'t': 'st', 'x': self._x, 'y': self._y, 'h': self._h, 'c': self._pc, 'f': self._fc, 's': self._shape, 'k': self._stretch})
        return len(_screen.ops)

    def clearstamp(self, stampid):
        pass

    def clearstamps(self, n=None):
        pass

    def undo(self):
        pass

    # --- tell about the state ----------------------------------------------------------
    def position(self):
        return Vec2D(self._x, self._y)

    pos = position

    def xcor(self):
        return self._x

    def ycor(self):
        return self._y

    def heading(self):
        return self._h

    def distance(self, x, y=None):
        if y is None:
            x, y = x if not isinstance(x, RawTurtle) else x.position()
        return math.hypot(self._x - x, self._y - y)

    def towards(self, x, y=None):
        if y is None:
            x, y = x if not isinstance(x, RawTurtle) else x.position()
        return math.degrees(math.atan2(y - self._y, x - self._x)) % self._FULL

    def degrees(self, fullcircle=360.0):
        self._FULL = float(fullcircle)

    def radians(self):
        self._FULL = 2 * math.pi

    # --- pen ---------------------------------------------------------------------------
    def pendown(self):
        self._down = True

    pd = down = pendown

    def penup(self):
        self._down = False

    pu = up = penup

    def isdown(self):
        return self._down

    def pensize(self, width=None):
        if width is None:
            return self._size
        self._size = width

    width = pensize

    def speed(self, speed=None):
        names = {'fastest': 0, 'fast': 10, 'normal': 6, 'slow': 3, 'slowest': 1}
        if speed is None:
            return self._speed
        if isinstance(speed, str):
            speed = names.get(speed, 3)
        self._speed = int(speed) if 0.5 < speed < 10.5 else 0

    def pen(self, pen=None, **pendict):
        if pen is None and not pendict:
            return {'shown': self._visible, 'pendown': self._down, 'pencolor': self._pc, 'fillcolor': self._fc,
                    'pensize': self._size, 'speed': self._speed}
        p = dict(pen or {}, **pendict)
        if 'pendown' in p:
            self._down = bool(p['pendown'])
        if 'pencolor' in p:
            self.pencolor(p['pencolor'])
        if 'fillcolor' in p:
            self.fillcolor(p['fillcolor'])
        if 'pensize' in p:
            self._size = p['pensize']
        if 'speed' in p:
            self.speed(p['speed'])
        if 'shown' in p:
            self._visible = bool(p['shown'])

    def pencolor(self, *args):
        if not args:
            return self._pc
        self._pc = _screen.color(*args)
        self._cursor()

    def fillcolor(self, *args):
        if not args:
            return self._fc
        self._fc = _screen.color(*args)
        self._cursor()

    def color(self, *args):
        if not args:
            return (self._pc, self._fc)
        if len(args) == 2 and not isinstance(args[0], (int, float)):
            self._pc, self._fc = _screen.color(args[0]), _screen.color(args[1])
        else:
            self._pc = self._fc = _screen.color(*args)
        self._cursor()

    def colormode(self, cmode=None):
        return _screen.colormode(cmode)

    def filling(self):
        return self._fill is not None

    def begin_fill(self):
        if self._fill is None:
            self._fill = [(self._x, self._y)]
            self._fill_at = len(_screen.ops)
            self._fill_color = self._fc

    def end_fill(self):
        if self._fill is not None:
            pts = self._fill
            self._fill = None
            if len(pts) > 2 and len(_screen.ops) < _MAX_OPS:
                # inserted where begin_fill happened, so the outline that was drawn meanwhile stays on top
                _screen.ops.insert(self._fill_at, {'t': 'f', 'p': [[round(x, 2), round(y, 2)] for x, y in pts], 'c': self._fill_color})

    # --- visibility / shape ------------------------------------------------------------
    def showturtle(self):
        self._visible = True
        self._cursor()

    st = showturtle

    def hideturtle(self):
        self._visible = False
        self._cursor()

    ht = hideturtle

    def isvisible(self):
        return self._visible

    def shape(self, name=None):
        if name is None:
            return self._shape
        self._shape = name if name in _SHAPES else 'classic'
        self._cursor()

    def shapesize(self, stretch_wid=None, stretch_len=None, outline=None):
        if stretch_wid is None and stretch_len is None:
            return (self._stretch, self._stretch, 1)
        self._stretch = float(stretch_len if stretch_len is not None else stretch_wid)
        self._cursor()

    turtlesize = shapesize

    def getscreen(self):
        return _screen

    def getturtle(self):
        return self

    getpen = getturtle

    def clear(self):
        _screen.add({'t': 'cl', 'i': self._id})

    def reset(self):
        self.clear()
        self._reset_state()

    def write(self, arg, move=False, align='left', font=('Arial', 8, 'normal')):
        _screen.add({'t': 'w', 'x': self._x, 'y': self._y, 's': str(arg), 'c': self._pc, 'a': align,
                     'f': [str(font[0]), int(font[1]), str(font[2]) if len(font) > 2 else 'normal']})

    def onclick(self, *a, **k):
        pass

    onrelease = ondrag = onclick

    def tracer(self, n=None, delay=None):
        return 1

    def delay(self, delay=None):
        return 10

    def screensize(self, *a, **k):
        return _screen.screensize(*a, **k)

    def setundobuffer(self, size):
        pass

    def undobufferentries(self):
        return 0

    def clone(self):
        t = Turtle()
        t._x, t._y, t._h, t._down = self._x, self._y, self._h, self._down
        t._pc, t._fc, t._size, t._shape, t._visible = self._pc, self._fc, self._size, self._shape, self._visible
        t._cursor()
        return t

    def mainloop(self):
        pass

    done = mainloop


class Turtle(RawTurtle):
    pass


Pen = Turtle
RawPen = RawTurtle

# ---- module level functions (turtle.forward(50) etc.), all driving one default turtle --------------------------
_default = None


def _pen():
    global _default
    if _default is None:
        _default = Turtle()
    return _default


def _turtle_function(name):
    def f(*args, **kwargs):
        return getattr(_pen(), name)(*args, **kwargs)
    f.__name__ = name
    return f


def _screen_function(name):
    def f(*args, **kwargs):
        return getattr(_screen, name)(*args, **kwargs)
    f.__name__ = name
    return f


_TURTLE_FUNCS = (
    'forward fd back backward bk left lt right rt goto setpos setposition setx sety setheading seth home circle dot stamp '
    'clearstamp clearstamps undo position pos xcor ycor heading distance towards degrees radians pendown pd down penup pu up '
    'isdown pensize width speed pen pencolor fillcolor color filling begin_fill end_fill showturtle st hideturtle ht isvisible '
    'shape shapesize turtlesize getturtle getpen write clone setundobuffer undobufferentries'
).split()
_SCREEN_FUNCS = (
    'bgcolor title setup screensize window_width window_height colormode tracer delay update clearscreen resetscreen mainloop done '
    'exitonclick bye listen onkey onkeypress onkeyrelease onclick onscreenclick ontimer mode textinput numinput getcanvas '
    'register_shape addshape shapes setworldcoordinates'
).split()
for _n in _TURTLE_FUNCS:
    globals()[_n] = _turtle_function(_n)
for _n in _SCREEN_FUNCS:
    globals()[_n] = _screen_function(_n)


def clear():
    _pen().clear()


def reset():
    _pen().reset()


def getscreen():
    return _screen


def onclick(*a, **k):
    pass


def onrelease(*a, **k):
    pass


def ondrag(*a, **k):
    pass


__all__ = [n for n in list(globals()) if not n.startswith('_') and n not in ('json', 'math', 'forked_bridge')]


# ---- hand-off to the page ---------------------------------------------------------------------------------------
def _forked_flush():
    """Called by the Python worker when the program ends: sends everything that was drawn to the canvas."""
    if _screen.emitted or not _screen.ops:
        return
    _screen.emitted = True
    forked_bridge.emit('turtle', json.dumps({
        'w': _screen.w, 'h': _screen.h, 'bg': 'white', 'title': _screen.ttl,
        'ops': _screen.ops, 'truncated': len(_screen.ops) >= _MAX_OPS,
    }))
