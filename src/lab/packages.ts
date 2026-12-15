/**
 * Package catalogue for Code Lab. Nothing here is bundled into the site: packages are fetched on demand, inside the
 * sandboxed worker, from the same CDNs the official docs use.
 *
 *  Python      Pyodide distribution (loadPackage / loadPackagesFromImports, from jsDelivr)  +  pure-Python wheels from PyPI (micropip)
 *  JavaScript  any npm package that runs in a browser, as an ES module from jsDelivr (…/npm/<pkg>/+esm)
 *
 * Shared by the UI (Packages panel) and by the Python worker (import name → PyPI name).
 */
export type PkgDomain = 'data' | 'ai' | 'viz' | 'web' | 'embedded' | 'science' | 'db' | 'media' | 'utils'

export const DOMAINS: { id: PkgDomain; en: string; ar: string }[] = [
  { id: 'data', en: 'Data analysis', ar: 'تحليل البيانات' },
  { id: 'ai', en: 'AI & machine learning', ar: 'الذكاء الاصطناعي وتعلّم الآلة' },
  { id: 'viz', en: 'Plotting & drawing', ar: 'الرسم والمخططات' },
  { id: 'web', en: 'Web', ar: 'الويب' },
  { id: 'embedded', en: 'Embedded & electronics', ar: 'الأنظمة المدمجة والإلكترونيات' },
  { id: 'science', en: 'Science & math', ar: 'العلوم والرياضيات' },
  { id: 'db', en: 'Databases', ar: 'قواعد البيانات' },
  { id: 'media', en: 'Images & audio', ar: 'الصور والصوت' },
  { id: 'utils', en: 'Utilities', ar: 'أدوات مساعدة' },
]

export interface PyPkg {
  /** Name used in `import …`. */
  module: string
  /** Distribution name (what Pyodide / PyPI call it). */
  dist: string
  /** pyodide = built for Pyodide (fast, includes native code); pypi = pure-Python wheel installed with micropip; builtin = part of Code Lab itself (nothing to download). */
  src: 'pyodide' | 'pypi' | 'builtin'
  domain: PkgDomain
  en: string
  ar: string
  /** Line inserted by the "Add import" button. */
  snippet: string
}

export interface JsPkg {
  /** Name used in `import … from '<name>'`. */
  name: string
  /** What is actually loaded from jsDelivr (pinned major version and/or sub-path). */
  spec: string
  domain: PkgDomain
  en: string
  ar: string
  snippet: string
}

const py = (module: string, dist: string, src: PyPkg['src'], domain: PkgDomain, en: string, ar: string, snippet: string): PyPkg => ({ module, dist, src, domain, en, ar, snippet })
const js = (name: string, spec: string, domain: PkgDomain, en: string, ar: string, snippet: string): JsPkg => ({ name, spec, domain, en, ar, snippet })

export const PY_PACKAGES: PyPkg[] = [
  // ── Data analysis
  py('numpy', 'numpy', 'pyodide', 'data', 'Arrays and linear algebra', 'المصفوفات والجبر الخطي', 'import numpy as np'),
  py('pandas', 'pandas', 'pyodide', 'data', 'Tables and data wrangling', 'جداول البيانات وتنظيفها وتحليلها', 'import pandas as pd'),
  py('polars', 'polars', 'pyodide', 'data', 'Fast DataFrames', 'جداول بيانات سريعة', 'import polars as pl'),
  py('scipy', 'scipy', 'pyodide', 'data', 'Statistics, signal processing, optimisation', 'الإحصاء ومعالجة الإشارات والتحسين', 'from scipy import stats'),
  py('statsmodels', 'statsmodels', 'pyodide', 'data', 'Statistical models and tests', 'النماذج والاختبارات الإحصائية', 'import statsmodels.api as sm'),
  py('xarray', 'xarray', 'pyodide', 'data', 'Labelled multi-dimensional arrays', 'مصفوفات متعددة الأبعاد بأسماء', 'import xarray as xr'),
  py('pyarrow', 'pyarrow', 'pyodide', 'data', 'Columnar data and Parquet', 'بيانات عمودية وملفات Parquet', 'import pyarrow as pa'),
  py('openpyxl', 'openpyxl', 'pypi', 'data', 'Read and write Excel .xlsx files', 'قراءة وكتابة ملفات Excel', 'import openpyxl'),
  py('xlrd', 'xlrd', 'pyodide', 'data', 'Read old Excel .xls files', 'قراءة ملفات Excel القديمة', 'import xlrd'),
  py('tabulate', 'tabulate', 'pypi', 'data', 'Pretty text tables', 'جداول نصية منسّقة', 'from tabulate import tabulate'),
  // ── AI & machine learning
  py('sklearn', 'scikit-learn', 'pyodide', 'ai', 'Classic machine learning', 'تعلّم الآلة الكلاسيكي', 'from sklearn.linear_model import LinearRegression'),
  py('xgboost', 'xgboost', 'pyodide', 'ai', 'Gradient-boosted trees', 'أشجار القرار المعزَّزة', 'import xgboost as xgb'),
  py('lightgbm', 'lightgbm', 'pyodide', 'ai', 'Fast gradient boosting', 'تعزيز التدرّج السريع', 'import lightgbm as lgb'),
  py('nltk', 'nltk', 'pyodide', 'ai', 'Natural language processing', 'معالجة اللغات الطبيعية', 'import nltk'),
  py('sentencepiece', 'sentencepiece', 'pyodide', 'ai', 'Tokenizer training for language models', 'تدريب المُرمِّزات للنماذج اللغوية', 'import sentencepiece as spm'),
  py('cv2', 'opencv-python', 'pyodide', 'ai', 'Computer vision', 'الرؤية الحاسوبية', 'import cv2'),
  py('skimage', 'scikit-image', 'pyodide', 'ai', 'Image processing', 'معالجة الصور', 'from skimage import filters'),
  py('networkx', 'networkx', 'pyodide', 'ai', 'Graphs and networks', 'الرسوم البيانية والشبكات', 'import networkx as nx'),
  // ── Plotting & drawing
  py('matplotlib', 'matplotlib', 'pyodide', 'viz', 'Plots and charts (shown in Output)', 'المخططات والرسوم (تظهر في الناتج)', 'import matplotlib.pyplot as plt'),
  py('seaborn', 'seaborn', 'pypi', 'viz', 'Statistical plots on top of Matplotlib', 'رسوم إحصائية فوق Matplotlib', 'import seaborn as sns'),
  py('turtle', 'turtle', 'builtin', 'viz', 'Turtle graphics, drawn on a canvas', 'رسومات السلحفاة (turtle) على لوحة', 'import turtle'),
  py('PIL', 'Pillow', 'pyodide', 'viz', 'Draw and edit images', 'الرسم وتحرير الصور', 'from PIL import Image, ImageDraw'),
  py('wordcloud', 'wordcloud', 'pyodide', 'viz', 'Word clouds', 'سحب الكلمات', 'from wordcloud import WordCloud'),
  py('svgwrite', 'svgwrite', 'pyodide', 'viz', 'Create SVG drawings', 'إنشاء رسوم SVG', 'import svgwrite'),
  // ── Web
  py('bs4', 'beautifulsoup4', 'pyodide', 'web', 'Parse HTML and XML', 'تحليل HTML وXML', 'from bs4 import BeautifulSoup'),
  py('lxml', 'lxml', 'pyodide', 'web', 'Fast XML/HTML toolkit', 'أدوات XML/HTML سريعة', 'from lxml import etree'),
  py('jinja2', 'Jinja2', 'pyodide', 'web', 'HTML templates', 'قوالب HTML', 'from jinja2 import Template'),
  py('flask', 'flask', 'pypi', 'web', 'Micro web framework (routes, test client)', 'إطار ويب مصغّر (مسارات وعميل اختبار)', 'from flask import Flask'),
  py('markdown', 'markdown', 'pypi', 'web', 'Markdown to HTML', 'تحويل Markdown إلى HTML', 'import markdown'),
  py('requests', 'requests', 'pyodide', 'web', 'HTTP client (browser CORS rules apply)', 'عميل HTTP (تسري قواعد CORS في المتصفح)', 'import requests'),
  py('httpx', 'httpx', 'pyodide', 'web', 'Modern HTTP client', 'عميل HTTP حديث', 'import httpx'),
  py('pydantic', 'pydantic', 'pyodide', 'web', 'Data validation with type hints', 'التحقق من البيانات بالأنواع', 'from pydantic import BaseModel'),
  // ── Embedded & electronics
  py('bitarray', 'bitarray', 'pyodide', 'embedded', 'Compact arrays of bits', 'مصفوفات بِتّات مضغوطة', 'from bitarray import bitarray'),
  py('bitstring', 'bitstring', 'pyodide', 'embedded', 'Build and read binary data bit by bit', 'بناء وقراءة البيانات الثنائية بِتّاً بِتّاً', 'from bitstring import BitArray'),
  py('crcmod', 'crcmod', 'pyodide', 'embedded', 'CRC checksums (CRC-16, Modbus…)', 'مجاميع تحقق CRC (‏CRC-16 وModbus…)', 'import crcmod.predefined'),
  py('crc32c', 'crc32c', 'pyodide', 'embedded', 'CRC32C checksum', 'مجموع تحقق CRC32C', 'import crc32c'),
  py('cobs', 'cobs', 'pyodide', 'embedded', 'COBS framing for serial protocols', 'تأطير COBS للبروتوكولات التسلسلية', 'from cobs import cobs'),
  py('msgpack', 'msgpack', 'pyodide', 'embedded', 'Compact binary serialisation', 'تسلسل ثنائي مضغوط', 'import msgpack'),
  py('construct', 'construct', 'pypi', 'embedded', 'Declare binary packet formats', 'وصف صيغ الحزم الثنائية', 'from construct import Struct, Int8ub, Int16sb'),
  py('intelhex', 'intelhex', 'pypi', 'embedded', 'Read and write firmware .hex files', 'قراءة وكتابة ملفات البرنامج الثابت ‎.hex', 'from intelhex import IntelHex'),
  py('control', 'control', 'pypi', 'embedded', 'Control-systems analysis (PID, transfer functions)', 'تحليل أنظمة التحكم (‏PID ودوال النقل)', 'import control'),
  py('casadi', 'casadi', 'pyodide', 'embedded', 'Optimisation and model-based control', 'التحسين والتحكم المبني على النماذج', 'import casadi as ca'),
  // ── Science & math
  py('sympy', 'sympy', 'pyodide', 'science', 'Symbolic mathematics', 'الرياضيات الرمزية', 'import sympy as sp'),
  py('mpmath', 'mpmath', 'pyodide', 'science', 'Arbitrary-precision numbers', 'أعداد بدقة عشوائية', 'import mpmath'),
  py('cvxpy', 'cvxpy-base', 'pyodide', 'science', 'Convex optimisation', 'التحسين المحدَّب', 'import cvxpy as cp'),
  py('astropy', 'astropy', 'pyodide', 'science', 'Astronomy', 'علم الفلك', 'from astropy import units as u'),
  py('Bio', 'biopython', 'pyodide', 'science', 'Bioinformatics', 'المعلوماتية الحيوية', 'from Bio.Seq import Seq'),
  py('shapely', 'shapely', 'pyodide', 'science', 'Geometry and GIS shapes', 'الأشكال الهندسية ونظم المعلومات الجغرافية', 'from shapely.geometry import Point'),
  py('geopandas', 'geopandas', 'pyodide', 'science', 'Geospatial data frames', 'جداول البيانات الجغرافية', 'import geopandas as gpd'),
  py('pyproj', 'pyproj', 'pyodide', 'science', 'Map projections and coordinates', 'إسقاطات الخرائط والإحداثيات', 'import pyproj'),
  py('uncertainties', 'uncertainties', 'pyodide', 'science', 'Numbers with error propagation', 'أعداد مع انتشار الخطأ', 'from uncertainties import ufloat'),
  py('unyt', 'unyt', 'pyodide', 'science', 'Physical units', 'الوحدات الفيزيائية', 'import unyt'),
  py('pywt', 'pywavelets', 'pyodide', 'science', 'Wavelet transforms', 'تحويلات المويجات', 'import pywt'),
  py('igraph', 'igraph', 'pyodide', 'science', 'Graph algorithms', 'خوارزميات الرسوم البيانية', 'import igraph'),
  py('pint', 'pint', 'pypi', 'science', 'Units and conversions', 'الوحدات والتحويل بينها', 'import pint'),
  // ── Databases
  py('sqlite3', 'sqlite3', 'builtin', 'db', 'Built-in SQL database (in memory)', 'قاعدة بيانات SQL مدمجة (في الذاكرة)', 'import sqlite3'),
  py('sqlalchemy', 'sqlalchemy', 'pyodide', 'db', 'SQL toolkit and ORM', 'أدوات SQL وربط الكائنات بالجداول', 'from sqlalchemy import create_engine'),
  py('duckdb', 'duckdb', 'pyodide', 'db', 'Analytical SQL on tables and files', 'SQL تحليلي على الجداول والملفات', 'import duckdb'),
  py('peewee', 'peewee', 'pyodide', 'db', 'Small ORM', 'ORM صغير', 'import peewee'),
  // ── Images & audio
  py('imageio', 'imageio', 'pyodide', 'media', 'Read and write images', 'قراءة وكتابة الصور', 'import imageio.v3 as iio'),
  py('soundfile', 'soundfile', 'pyodide', 'media', 'Read and write audio files', 'قراءة وكتابة ملفات الصوت', 'import soundfile as sf'),
  // ── Utilities
  py('click', 'click', 'pyodide', 'utils', 'Command-line interfaces', 'واجهات سطر الأوامر', 'import click'),
  py('pytz', 'pytz', 'pyodide', 'utils', 'Time zones', 'المناطق الزمنية', 'import pytz'),
  py('rich', 'rich', 'pyodide', 'utils', 'Rich text and tables in the terminal', 'نصوص وجداول منسّقة في الطرفية', 'from rich import print'),
  py('tqdm', 'tqdm', 'pyodide', 'utils', 'Progress bars', 'أشرطة التقدّم', 'from tqdm import tqdm'),
  py('yaml', 'pyyaml', 'pyodide', 'utils', 'YAML files', 'ملفات YAML', 'import yaml'),
  py('regex', 'regex', 'pyodide', 'utils', 'Advanced regular expressions', 'تعابير نمطية متقدمة', 'import regex'),
  py('dateutil', 'python-dateutil', 'pyodide', 'utils', 'Dates and time zones', 'التواريخ والمناطق الزمنية', 'from dateutil import parser'),
  py('orjson', 'orjson', 'pyodide', 'utils', 'Very fast JSON', 'JSON فائق السرعة', 'import orjson'),
  py('cryptography', 'cryptography', 'pyodide', 'utils', 'Encryption and hashing', 'التشفير والتجزئة', 'from cryptography.fernet import Fernet'),
  py('attrs', 'attrs', 'pyodide', 'utils', 'Classes without boilerplate', 'أصناف بلا تكرار', 'import attrs'),
  py('toolz', 'toolz', 'pyodide', 'utils', 'Functional-programming helpers', 'أدوات البرمجة الوظيفية', 'import toolz'),
  py('joblib', 'joblib', 'pyodide', 'utils', 'Caching and pipelines', 'التخزين المؤقت وخطوط المعالجة', 'import joblib'),
  py('pytest', 'pytest', 'pyodide', 'utils', 'Testing', 'الاختبارات', 'import pytest'),
]

export const JS_PACKAGES: JsPkg[] = [
  // ── Data analysis
  js('lodash', 'lodash-es@4', 'data', 'Utility belt for arrays, objects and collections', 'أدوات للمصفوفات والكائنات والمجموعات', "import _ from 'lodash'"),
  js('d3', 'd3@7', 'data', 'Scales, shapes and data transforms (use with SVG text)', 'المقاييس والأشكال وتحويلات البيانات (مع نص SVG)', "import * as d3 from 'd3'"),
  js('papaparse', 'papaparse@5', 'data', 'CSV parsing', 'قراءة ملفات CSV', "import Papa from 'papaparse'"),
  js('simple-statistics', 'simple-statistics', 'data', 'Statistics and regression', 'الإحصاء والانحدار', "import * as ss from 'simple-statistics'"),
  js('mathjs', 'mathjs', 'data', 'Matrices, units and expressions', 'المصفوفات والوحدات والتعابير', "import * as math from 'mathjs'"),
  js('dayjs', 'dayjs@1', 'data', 'Dates and times', 'التواريخ والأوقات', "import dayjs from 'dayjs'"),
  js('date-fns', 'date-fns', 'data', 'Date helpers', 'دوال مساعدة للتواريخ', "import { format } from 'date-fns'"),
  js('ramda', 'ramda', 'data', 'Functional-programming toolkit', 'أدوات البرمجة الوظيفية', "import * as R from 'ramda'"),
  js('immer', 'immer', 'data', 'Immutable updates', 'تحديث البيانات بلا تعديل مباشر', "import { produce } from 'immer'"),
  // ── AI & machine learning
  js('@tensorflow/tfjs', '@tensorflow/tfjs', 'ai', 'Neural networks and tensors (CPU backend in the lab)', 'الشبكات العصبية والتنسورات (على المعالج في المعمل)', "import * as tf from '@tensorflow/tfjs'"),
  js('ml-matrix', 'ml-matrix', 'ai', 'Matrix algebra (SVD, QR, eigen)', 'جبر المصفوفات (‏SVD وQR والقيم الذاتية)', "import { Matrix } from 'ml-matrix'"),
  js('ml-regression', 'ml-regression', 'ai', 'Linear and polynomial regression', 'الانحدار الخطي وكثير الحدود', "import { SimpleLinearRegression } from 'ml-regression'"),
  js('ml-kmeans', 'ml-kmeans', 'ai', 'K-means clustering', 'التجميع بخوارزمية K-means', "import { kmeans } from 'ml-kmeans'"),
  js('compromise', 'compromise', 'ai', 'Natural-language processing for English', 'معالجة اللغة الطبيعية للإنجليزية', "import nlp from 'compromise'"),
  // ── Plotting & drawing
  js('chart.js/auto', 'chart.js@4/auto', 'viz', 'Charts drawn on a canvas, then show(canvas)', 'مخططات تُرسم على لوحة ثم show(canvas)', "import Chart from 'chart.js/auto'"),
  // ── Web
  js('marked', 'marked', 'web', 'Markdown to HTML', 'تحويل Markdown إلى HTML', "import { marked } from 'marked'"),
  js('markdown-it', 'markdown-it', 'web', 'Markdown parser with plugins', 'محلّل Markdown مع إضافات', "import MarkdownIt from 'markdown-it'"),
  js('linkedom', 'linkedom', 'web', 'A DOM (document, querySelector) inside the worker', 'نموذج DOM (‏document وquerySelector) داخل العامل', "import { parseHTML } from 'linkedom'"),
  js('axios', 'axios', 'web', 'HTTP client (browser CORS rules apply)', 'عميل HTTP (تسري قواعد CORS في المتصفح)', "import axios from 'axios'"),
  js('zod', 'zod', 'web', 'Schema validation', 'التحقق من البيانات بمخططات', "import { z } from 'zod'"),
  js('qs', 'qs', 'web', 'Query-string parsing', 'قراءة نصوص الاستعلام', "import qs from 'qs'"),
  js('validator', 'validator', 'web', 'String validators (email, URL…)', 'التحقق من النصوص (بريد، رابط…)', "import validator from 'validator'"),
  // ── Embedded & electronics
  js('crc-32', 'crc-32', 'embedded', 'CRC-32 checksums', 'مجاميع تحقق CRC-32', "import CRC32 from 'crc-32'"),
  js('@msgpack/msgpack', '@msgpack/msgpack', 'embedded', 'Compact binary serialisation', 'تسلسل ثنائي مضغوط', "import { encode, decode } from '@msgpack/msgpack'"),
  js('cbor-x', 'cbor-x', 'embedded', 'CBOR encoding used by IoT devices', 'ترميز CBOR المستخدم في أجهزة إنترنت الأشياء', "import { encode, decode } from 'cbor-x'"),
  js('buffer', 'buffer', 'embedded', 'Node-style Buffer for raw bytes', 'مخزن Buffer بنمط Node للبايتات الخام', "import { Buffer } from 'buffer'"),
  // ── Utilities
  js('rxjs', 'rxjs@7', 'utils', 'Reactive streams', 'التدفقات التفاعلية', "import { of, map } from 'rxjs'"),
  js('pako', 'pako', 'utils', 'zlib / gzip compression', 'ضغط zlib وgzip', "import pako from 'pako'"),
  js('decimal.js', 'decimal.js', 'utils', 'Exact decimal arithmetic', 'حساب عشري دقيق', "import Decimal from 'decimal.js'"),
  js('yaml', 'yaml', 'utils', 'YAML parser', 'قراءة ملفات YAML', "import YAML from 'yaml'"),
  js('uuid', 'uuid', 'utils', 'Unique IDs', 'معرّفات فريدة', "import { v4 as uuid } from 'uuid'"),
]

/** import name → micropip requirement, for the PyPI (pure-Python) entries. */
export const PYPI_BY_MODULE: Record<string, string> = Object.fromEntries(PY_PACKAGES.filter((p) => p.src === 'pypi').map((p) => [p.module, p.dist]))

/** What the learner writes → what is loaded (adds the pinned version / sub-path). */
export const JS_ALIASES: Record<string, string> = Object.fromEntries([
  ...JS_PACKAGES.filter((p) => p.name !== p.spec).map((p) => [p.name, p.spec]),
  ['lodash-es', 'lodash-es@4'],
])

/** A PyPI requirement such as `tabulate`, `rich>=13` or `pandas[excel]`. Rejects URLs, paths and shell-looking text. */
export const validPipSpec = (s: string): boolean => /^[A-Za-z0-9][A-Za-z0-9._-]*(\[[A-Za-z0-9,._-]+\])?([<>=!~]=?[A-Za-z0-9.*+!-]+(,[<>=!~]=?[A-Za-z0-9.*+!-]+)*)?$/.test(s)
