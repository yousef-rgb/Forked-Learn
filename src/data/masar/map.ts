import type { Lang } from '../../i18n'

/**
 * The link between the two halves of a path: every Masar Neonz video lesson belongs to the Quest Map chapter that practises it.
 * Titles are repeated here (the lesson text is lazy-loaded) and `npm run test:paths` checks they stay equal to the content files.
 */
export interface PathVideo { track: 'cs' | 'python' | 'js'; order: number; quest: string; title: Record<Lang, string> }

export const PATH_VIDEOS: PathVideo[] = [
  { track: 'cs', order: 1, quest: 'q-cs1', title: { ar: 'التفكير الحاسوبي وحل المشكلات', en: 'Computational Thinking and Problem Solving' } },
  { track: 'cs', order: 2, quest: 'q-cs3', title: { ar: 'الخوارزميات وتحليل التعقيد', en: 'Algorithms and Complexity Analysis' } },
  { track: 'cs', order: 3, quest: 'q-cs3', title: { ar: 'بنى البيانات المتقدمة', en: 'Advanced Data Structures' } },
  { track: 'cs', order: 4, quest: 'q-cs2', title: { ar: 'العمارة الحاسوبية والمنطق الرقمي', en: 'Computer Architecture and Digital Logic' } },
  { track: 'cs', order: 5, quest: 'q-cs2', title: { ar: 'نظم التشغيل', en: 'Operating Systems' } },
  { track: 'cs', order: 6, quest: 'q-cs4', title: { ar: 'شبكات الحاسوب وعمارة الإنترنت', en: 'Computer Networks and Internet Architecture' } },
  { track: 'cs', order: 7, quest: 'q-cs4', title: { ar: 'نظم قواعد البيانات', en: 'Database Systems' } },
  { track: 'cs', order: 8, quest: 'q-cs-boss', title: { ar: 'لغات البرمجة والمترجمات', en: 'Programming Languages and Compilers' } },
  { track: 'cs', order: 9, quest: 'q-cs4', title: { ar: 'هندسة البرمجيات وتصميم الأنظمة', en: 'Software Engineering and System Design' } },
  { track: 'cs', order: 10, quest: 'q-cs-boss', title: { ar: 'أساسيات الذكاء الاصطناعي والتعلم الآلي', en: 'Artificial Intelligence and Machine Learning Fundamentals' } },
  { track: 'python', order: 1, quest: 'q-py1', title: { ar: 'مقدمة في بايثون وأول برنامج', en: 'Your First Python Program' } },
  { track: 'python', order: 2, quest: 'q-py1', title: { ar: 'المتغيرات وأنواع البيانات', en: 'Variables and Data Types' } },
  { track: 'python', order: 3, quest: 'q-py2', title: { ar: 'العوامل والنصوص والإدخال', en: 'Operators, Strings, and Input' } },
  { track: 'python', order: 4, quest: 'q-py2', title: { ar: 'الجمل الشرطية', en: 'Making Decisions with Conditions' } },
  { track: 'python', order: 5, quest: 'q-py2', title: { ar: 'الحلقات التكرارية', en: 'Repeating Things with Loops' } },
  { track: 'python', order: 6, quest: 'q-py3', title: { ar: 'القوائم والصفوف', en: 'Lists and Tuples' } },
  { track: 'python', order: 7, quest: 'q-py3', title: { ar: 'القواميس والمجموعات', en: 'Dictionaries and Sets' } },
  { track: 'python', order: 8, quest: 'q-py4', title: { ar: 'الدوال', en: 'Functions' } },
  { track: 'python', order: 9, quest: 'q-py5', title: { ar: 'الملفات والأخطاء', en: 'Files and Exceptions' } },
  { track: 'python', order: 10, quest: 'q-py5', title: { ar: 'البرمجة الكائنية', en: 'Classes and Objects' } },
  { track: 'js', order: 1, quest: 'q-js1', title: { ar: 'أول برنامج بلغة جافاسكريبت', en: 'Your First JavaScript Program' } },
  { track: 'js', order: 2, quest: 'q-js1', title: { ar: 'المتغيرات وأنواع البيانات', en: 'Variables and Data Types' } },
  { track: 'js', order: 3, quest: 'q-js2', title: { ar: 'المعاملات والتعبيرات', en: 'Operators and Expressions' } },
  { track: 'js', order: 4, quest: 'q-js2', title: { ar: 'الشروط وعبارة switch', en: 'Conditions and Switch' } },
  { track: 'js', order: 5, quest: 'q-js2', title: { ar: 'الحلقات والتكرار', en: 'Loops and Iteration' } },
  { track: 'js', order: 6, quest: 'q-js2', title: { ar: 'الدوال والنطاق', en: 'Functions and Scope' } },
  { track: 'js', order: 7, quest: 'q-js3', title: { ar: 'المصفوفات والكائنات', en: 'Arrays and Objects' } },
  { track: 'js', order: 8, quest: 'q-js4', title: { ar: 'جافاسكريبت المتقدمة وميزات ES6+', en: 'Advanced JavaScript and ES6+' } },
  { track: 'js', order: 9, quest: 'q-js5', title: { ar: 'الـ DOM وواجهات المتصفح', en: 'The DOM and Browser APIs' } },
  { track: 'js', order: 10, quest: 'q-js6', title: { ar: 'جافاسكريبت غير المتزامنة وتطبيق حقيقي', en: 'Asynchronous JavaScript and a Real Application' } },
]

export const videosOfQuest = (questId: string) => PATH_VIDEOS.filter((v) => v.quest === questId)
export const pathVideo = (track: string, order: number) => PATH_VIDEOS.find((v) => v.track === track && v.order === order)
