/**
 * Lightweight, dependency-free intent detection (English + Arabic).
 * It only decides what the *composer* does with a message; the manual mode switch (Auto/Chat/Image) always wins.
 *
 * English words use \b so "icon" does not match "silicon" and "logo" does not match "analogous".
 * (\b does not work for Arabic, so the Arabic words sit in a separate alternative.)
 */
export type Intent = 'chat' | 'generate' | 'edit' | 'both'

const GEN_VERB = /\b(generate|create|draw|make me|make a|design|render|paint|illustrate|imagine|produce|sketch)\b|(ولد|اعمل|اعملي|صمم|ارسم|ارسملي|انشئ|أنشئ|اصنع|عايز|عاوز|أريد|اريد)/i
const IMG_NOUN = /\b(images?|pictures?|photos?|illustrations?|logos?|posters?|wallpapers?|artworks?|icons?|banners?|portraits?|infographics?|avatars?|stickers?|drawings?|thumbnails?)\b|(صورة|صوره|صور|رسمة|رسمه|لوجو|شعار|بوستر|خلفية|ايقونة|أيقونة|انفوجراف|إنفوجراف|رسم)/i
/** Visual-scene wording that makes a bare "generate/create …" an image request even without the word "image". */
const VISUAL = /\b(cinematic|photorealistic|realistic|futuristic|pixel art|watercolor|oil painting|anime|3d render|concept art|digital art|at night|at sunset|sunset|neon|4k|8k)\b|(مستقبلي|واقعي|سينمائي)/i
const DRAW_ONLY = /^\s*(draw|paint|sketch|ارسم|ارسملي)(\s|$)/i
const IMG_OF = /\b(image|picture|photo|illustration) of\b|(صورة|صوره|رسمة) (ل|عن)/i
const EDIT_VERB = /\b(make (it|this|the|him|her|them)|change|edit|remove|replace|add|turn (it|this)|brighten|darken|more|less|cinematic|background|lighting|style|enhance)\b|(غير|عدل|شيل|احذف|ضيف|خلي|حول|اجعل|زود|قلل)/i
const EXPLAIN = /^\s*(explain|what is|what's|what are|how (do|does|to|can)|why|define|who|when|summarize|translate)\b|^\s*(اشرح|يعني ايه|ايه هو|إيه|ازاي|كيف|لماذا|ليه|عرف|لخص|ترجم)/i
const ANALYZE = /\b(explain|describe|analy[sz]e|what is in|what's in)\b|(اشرح|وصف|حلل|ايه اللي في)/i

/** Programming context: "create a React component that shows an image" is a coding request, not an image request. */
const CODE_CTX = /```|\b(function|component|react|vue|angular|css|html|javascript|typescript|python|java|sql|api|backend|frontend|script|code|class|variable|loop|array|canvas|svg|bug|error|library|framework|json|tailwind|npm|node)\b|(كود|برمجة|دالة|فانكشن|ايرور|خطأ برمجي)/i
/** An unmistakable image request ("create an image of…", "make a logo for…") wins over code words. */
const EXPLICIT_IMAGE = /\b(generate|create|draw|make|design|produce)\s+(me\s+)?(an?\s+)?(\w+\s+)?(image|picture|photo|logo|poster|illustration|artwork|wallpaper|avatar|sticker)\s+(of|for|showing|with)\b|(ارسم|صمم|ولد|اعمل|اعملي)\s+(لي\s+|ليا\s+)?(صورة|صوره|لوجو|بوستر|شعار)/i

export function detectIntent(text: string, ctx: { hasRefs: boolean; hasRecentImage: boolean }): Intent {
  const t = text.trim()
  if (!t) return 'chat'
  const wantsNew = (GEN_VERB.test(t) && (IMG_NOUN.test(t) || VISUAL.test(t))) || IMG_OF.test(t) || DRAW_ONLY.test(t)
  if (CODE_CTX.test(t) && !EXPLICIT_IMAGE.test(t)) return 'chat'
  const pureQuestion = EXPLAIN.test(t) && !wantsNew
  if (pureQuestion) return 'chat'
  if (wantsNew) return ctx.hasRefs && ANALYZE.test(t) ? 'both' : ctx.hasRefs ? 'edit' : 'generate'
  if ((ctx.hasRefs || ctx.hasRecentImage) && EDIT_VERB.test(t) && t.length <= 400) return 'edit'
  return 'chat'
}

const AR_NOUN = '(?:ال)?(?:صورة|صوره|رسمة|رسمه|تصميم|لوجو|شعار|بوستر|خلفية)'
const AR_AGAIN = '(?:تاني(?:ة|ه)?|تانى|(?:مرة|مره) (?:تانية|تانيه|تاني|أخرى|اخرى)|من جديد)'
const REPEAT: RegExp[] = [
  // أعد إنشاء الصورة / عيد توليدها / كرر الصورة
  new RegExp(`(?<=^|\\s)[وتن]?(?:أعد|اعد|أعيد|اعيد|عيد|كرر|كرّر)(?:لي|ليا)?\\s+(?:(?:إنشاء|انشاء|توليد|رسم|تصميم|عمل)(?:ها)?(?:\\s+${AR_NOUN})?|${AR_NOUN}|(?:عملها|رسمها|توليدها))`),
  new RegExp(`(?<=^|\\s)[وتن]?(?:أعد|اعد|عيد)(?:ها|هالي|يها)(?=\\s|$)`),
  // اعملها تاني / ولد الصورة دي مرة تانية
  new RegExp(`(?:اعمل|إعمل|أعمل|اعملي|ولد|ارسم|صمم|انشئ|أنشئ)(?:(?:ها|هالي|يها)|(?:لي)?\\s+(?=ال)${AR_NOUN}(?:\\s+دي)?)\\s+${AR_AGAIN}`),
  /\b(?:regenerate|re-?create|redo|remake|re-?draw)\b(?:\s+(?:it|(?:(?:the|that|this|my)\s+)?(?:last\s+|previous\s+)?(?:image|picture|photo|logo|poster|design)))?/i,
  /\b(?:generate|create|make|draw|do)\s+(?:it|that|(?:the|that|this|my)\s+(?:image|picture|photo|logo|poster|design))\s+again\b/i,
]
const FILLER = /(?<=^|\s)(?:من فضلك|لو سمحت|ممكن|بقى|كده|كدا|دي|ديه|تاني|تانى|تانية|مرة|مره|أخرى|اخرى|من جديد|اللي|التي|عملتها|عملتهالي|عملناها|قبل|السابقة|اللي فاتت|please|again|can you|the one|i made|you made|before|earlier)(?=\s|$)/gi

/**
 * "Make that picture again". `change` is what else the user asked for ('' = repeat as it was).
 * `namesImage` is false for a bare "regenerate", which only counts right after an image.
 */
export function parseRepeat(text: string): { change: string; namesImage: boolean } | null {
  const t = text.trim().replace(/[.!?؟،,]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!t || t.length > 300 || (CODE_CTX.test(t) && !IMG_NOUN.test(t))) return null
  for (const re of REPEAT) {
    const m = re.exec(t)
    if (!m) continue
    const change = (t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim().replace(FILLER, ' ').replace(/\s+/g, ' ').trim()
    return { change: change === 'و' ? '' : change, namesImage: IMG_NOUN.test(m[0]) || /(?:ها|it|that)$/i.test(m[0]) }
  }
  return null
}

/** "…the photo I sent" with nothing attached: the user means an earlier upload. */
export const mentionsUpload = (text: string): boolean =>
  /(?:الصورة|الصوره|صورتي)\s*(?:اللي|التي)?\s*(?:بعت|رفعت|أرسلت|ارسلت)|\b(?:image|picture|photo)\s+(?:that\s+)?i\s+(?:sent|uploaded|attached)\b/i.test(text)
