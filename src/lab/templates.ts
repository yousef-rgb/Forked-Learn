export type LabLang = 'python' | 'javascript'
/** A template may exist for one language only (for example Turtle is Python-only). */
export interface Template { id: string; title: string; code: Partial<Record<LabLang, string>> }

export const TEMPLATES: Template[] = [
  { id: 'hello', title: 'Hello, World', code: {
    python: 'name = "Forked Learn"\nprint(f"Hello, {name}!")\n',
    javascript: 'const name = "Forked Learn"\nconsole.log(`Hello, ${name}!`)\n' } },
  { id: 'loop', title: 'Loops & conditions', code: {
    python: 'for n in range(1, 16):\n    if n % 15 == 0:\n        print("FizzBuzz")\n    elif n % 3 == 0:\n        print("Fizz")\n    elif n % 5 == 0:\n        print("Buzz")\n    else:\n        print(n)\n',
    javascript: 'for (let n = 1; n <= 15; n++) {\n  if (n % 15 === 0) console.log("FizzBuzz")\n  else if (n % 3 === 0) console.log("Fizz")\n  else if (n % 5 === 0) console.log("Buzz")\n  else console.log(n)\n}\n' } },
  { id: 'functions', title: 'Functions', code: {
    python: 'def fib(n):\n    a, b = 0, 1\n    for _ in range(n):\n        a, b = b, a + b\n    return a\n\nprint([fib(i) for i in range(10)])\n',
    javascript: 'function fib(n) {\n  let [a, b] = [0, 1]\n  for (let i = 0; i < n; i++) [a, b] = [b, a + b]\n  return a\n}\n\nconsole.log(Array.from({ length: 10 }, (_, i) => fib(i)))\n' } },
  { id: 'collections', title: 'Lists & objects', code: {
    python: 'items = [{"name": "map", "price": 5}, {"name": "sword", "price": 25}]\ncheap = [i["name"] for i in items if i["price"] < 10]\nprint(cheap)\nprint(sum(i["price"] for i in items))\n',
    javascript: 'const items = [{ name: "map", price: 5 }, { name: "sword", price: 25 }]\nconst cheap = items.filter((i) => i.price < 10).map((i) => i.name)\nconsole.log(cheap)\nconsole.log(items.reduce((s, i) => s + i.price, 0))\n' } },
  { id: 'input', title: 'Read input (stdin)', code: {
    python: '# Type values in the Input tab, one per line.\nname = input("Name? ")\nage = int(input("Age? "))\nprint(f"{name} will be {age + 1} next year")\n',
    javascript: '// Type values in the Input tab, one per line.\nconst name = input("Name? ")\nconst age = Number(input("Age? "))\nconsole.log(`${name} will be ${age + 1} next year`)\n' } },
  { id: 'classes', title: 'Classes', code: {
    python: 'class Hero:\n    def __init__(self, name, hp=100):\n        self.name, self.hp = name, hp\n\n    def hit(self, dmg):\n        self.hp = max(0, self.hp - dmg)\n        return self\n\nh = Hero("Denia").hit(30).hit(25)\nprint(h.name, h.hp)\n',
    javascript: 'class Hero {\n  constructor(name, hp = 100) { this.name = name; this.hp = hp }\n  hit(dmg) { this.hp = Math.max(0, this.hp - dmg); return this }\n}\n\nconst h = new Hero("Denia").hit(30).hit(25)\nconsole.log(h.name, h.hp)\n' } },

  // ── Packages (loaded on demand: Pyodide packages / PyPI for Python, jsDelivr for JavaScript)
  { id: 'pandas', title: 'Data analysis (NumPy + pandas)', code: {
    python: String.raw`import numpy as np
import pandas as pd

scores = pd.DataFrame({
    "name": ["Nour", "Omar", "Salma", "Youssef"],
    "math": [88, 92, 79, 95],
    "cs": [91, 85, 98, 89],
})
scores["avg"] = scores[["math", "cs"]].mean(axis=1)
print(scores.sort_values("avg", ascending=False))
print()
print(scores.describe().round(1))
print("Correlation:", round(np.corrcoef(scores["math"], scores["cs"])[0, 1], 2))
`,
    javascript: String.raw`import _ from 'lodash'
import dayjs from 'dayjs'

const students = [
  { name: 'Nour', track: 'python', score: 88 },
  { name: 'Omar', track: 'js', score: 92 },
  { name: 'Salma', track: 'python', score: 97 },
  { id: 'turtle', title: 'Turtle drawing', code: {
    python: 'import turtle\n\nt = turtle.Turtle()\nt.speed(0)\nt.pensize(2)\nturtle.Screen().bgcolor("black")\n\ncolors = ["red", "orange", "yellow", "green", "cyan", "violet"]\nfor i in range(72):\n    t.pencolor(colors[i % 6])\n    t.forward(i * 3)\n    t.left(59)\n\nt.hideturtle()\nturtle.done()\n' } },
]
console.log(_.mapValues(_.groupBy(students, 'track'), (g) => _.meanBy(g, 'score')))
console.log('Deadline:', dayjs('2026-12-01').add(14, 'day').format('YYYY-MM-DD'))
` } },
  { id: 'plot', title: 'Plot a chart', code: {
    python: String.raw`import numpy as np
import matplotlib.pyplot as plt

x = np.linspace(0, 2 * np.pi, 200)
fig, ax = plt.subplots(figsize=(6, 3.5))
ax.plot(x, np.sin(x), label="sin(x)")
ax.plot(x, np.cos(x), label="cos(x)")
ax.set_title("Sine and cosine")
ax.legend()
ax.grid(alpha=0.3)
plt.show()  # the figure appears in the Output tab
`,
    javascript: String.raw`import Chart from 'chart.js/auto'

const canvas = createCanvas(640, 360) // an OffscreenCanvas
new Chart(canvas, {
  type: 'bar',
  data: { labels: ['HTML', 'CSS', 'JS', 'Python'], datasets: [{ label: 'Hours learned', data: [12, 9, 20, 25], backgroundColor: '#015fff' }] },
  options: { animation: false, responsive: false },
})
await show(canvas) // show() puts the picture in the Output tab
` } },
  { id: 'ml', title: 'Machine learning', code: {
    python: String.raw`from sklearn.datasets import load_iris
from sklearn.model_selection import train_test_split
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score

X, y = load_iris(return_X_y=True)
X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.25, random_state=42)
model = RandomForestClassifier(n_estimators=100, random_state=42).fit(X_train, y_train)
print("Accuracy:", round(accuracy_score(y_test, model.predict(X_test)), 3))
print("Feature importance:", model.feature_importances_.round(2))
`,
    javascript: String.raw`import { SimpleLinearRegression } from 'ml-regression'

const hours = [1, 2, 3, 4, 5, 6]
const score = [52, 58, 66, 71, 79, 84]
const model = new SimpleLinearRegression(hours, score)
console.log('slope', model.slope.toFixed(2), 'intercept', model.intercept.toFixed(2))
console.log('predict 8h:', model.predict(8).toFixed(1))
` } },
  { id: 'nn', title: 'Statistics & neural network', code: {
    python: String.raw`import seaborn as sns          # installed from PyPI the first time
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt

rng = np.random.default_rng(7)
df = pd.DataFrame({"hours": rng.uniform(1, 10, 80)})
df["score"] = 45 + 5 * df["hours"] + rng.normal(0, 6, 80)
sns.set_theme(style="whitegrid")
sns.regplot(data=df, x="hours", y="score")
plt.title("Study hours vs score")
plt.show()
`,
    javascript: String.raw`import * as tf from '@tensorflow/tfjs'

await tf.setBackend('cpu')
const xs = tf.tensor2d([[1], [2], [3], [4]])
const ys = tf.tensor2d([[3], [5], [7], [9]]) // y = 2x + 1
const model = tf.sequential({ layers: [tf.layers.dense({ units: 1, inputShape: [1] })] })
model.compile({ optimizer: tf.train.sgd(0.05), loss: 'meanSquaredError' })
await model.fit(xs, ys, { epochs: 150, verbose: 0 })
const out = await model.predict(tf.tensor2d([[10]])).data()
console.log('predict x=10 →', out[0].toFixed(2))
` } },
  { id: 'web', title: 'Web: parse HTML & templates', code: {
    python: String.raw`from bs4 import BeautifulSoup
from jinja2 import Template

html = '<ul id="courses"><li data-hours="12">Python</li><li data-hours="9">JavaScript</li><li data-hours="15">Algorithms</li></ul>'
soup = BeautifulSoup(html, "html.parser")
items = [(li.text, int(li["data-hours"])) for li in soup.select("#courses li")]
print(items)
print(Template("{% for name, h in items %}- {{ name }}: {{ h }}h\n{% endfor %}").render(items=items))
`,
    javascript: String.raw`import { parseHTML } from 'linkedom'
import { marked } from 'marked'

const { document } = parseHTML('<ul><li>HTML</li><li>CSS</li><li>JS</li></ul>')
console.log([...document.querySelectorAll('li')].map((li) => li.textContent))
console.log(marked.parse('# Hello\n\nThis is **Forked Learn**.'))
` } },
  { id: 'embedded', title: 'Embedded: packets & CRC', code: {
    python: String.raw`import struct
import crcmod.predefined
from bitstring import BitArray

crc16 = crcmod.predefined.mkCrcFun("crc-16")
# A sensor frame: start byte, sensor id, temperature x10 (signed), humidity, then CRC-16
payload = struct.pack(">BBhB", 0xAA, 7, 253, 61)
frame = payload + struct.pack(">H", crc16(payload))
print("frame :", frame.hex(" "))
start, sensor, temp10, hum, crc = struct.unpack(">BBhBH", frame)
print(f"sensor {sensor}: {temp10 / 10:.1f} C, {hum}% RH, crc ok = {crc == crc16(frame[:-2])}")
print("flags :", BitArray(uint=0b10100101, length=8).bin)
`,
    javascript: String.raw`import CRC32 from 'crc-32'
import { encode, decode } from '@msgpack/msgpack'

const frame = new Uint8Array([0xaa, 7, 0x00, 0xfd, 61])
console.log('hex:', [...frame].map((b) => b.toString(16).padStart(2, '0')).join(' '))
console.log('crc32:', (CRC32.buf(frame) >>> 0).toString(16))
const packed = encode({ sensor: 7, temp: 25.3, ok: true })
console.log('msgpack bytes:', packed.length, decode(packed))
` } },
  { id: 'draw', title: 'Draw a picture', code: {
    python: String.raw`from PIL import Image, ImageDraw

img = Image.new("RGB", (360, 200), "#0b0d12")
d = ImageDraw.Draw(img)
d.rectangle([20, 20, 340, 180], outline="#015fff", width=4)
d.ellipse([140, 60, 220, 140], fill="#f9ab00")
d.text((28, 28), "Forked Learn", fill="white")
show(img)  # show() displays pictures in the Output tab
`,
    javascript: String.raw`const c = createCanvas(360, 200)
const g = c.getContext('2d')
g.fillStyle = '#0b0d12'; g.fillRect(0, 0, 360, 200)
g.strokeStyle = '#015fff'; g.lineWidth = 4; g.strokeRect(20, 20, 320, 160)
g.fillStyle = '#f9ab00'; g.beginPath(); g.arc(180, 100, 40, 0, Math.PI * 2); g.fill()
await show(c)
` } },
  { id: 'math', title: 'Math & SQL', code: {
    python: String.raw`import sympy as sp
import duckdb
import pandas as pd

x = sp.symbols("x")
f = sp.sin(x) * sp.exp(-x)
print("f'(x) =", sp.diff(f, x))
print("solve x^2 - 5x + 6 = 0:", sp.solve(x**2 - 5 * x + 6, x))

sales = pd.DataFrame({"city": ["Cairo", "Giza", "Cairo", "Alex"], "total": [120, 80, 200, 150]})
con = duckdb.connect()
con.register("sales", sales)
print(con.sql("SELECT city, SUM(total) AS total FROM sales GROUP BY city ORDER BY total DESC").df())
`,
    javascript: String.raw`import * as math from 'mathjs'
import * as ss from 'simple-statistics'

const A = math.matrix([[2, 1], [1, 3]])
console.log('det(A) =', math.det(A))
console.log('inv(A) =', math.inv(A).toArray())
const data = [12, 15, 11, 18, 21, 16, 14]
console.log('mean', ss.mean(data), 'sd', ss.standardDeviation(data).toFixed(2))
` } },
]
export const blank = (lang: LabLang) => TEMPLATES[0].code[lang] ?? ''
