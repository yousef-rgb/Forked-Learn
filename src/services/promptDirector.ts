/**
 * Hidden "prompt director": turns a short request (any language) into a structured FLUX.2 prompt
 * before it reaches the image model. The result is stored with the image but never shown in the UI.
 * Pure helpers only; the language model call is injected so this file can be tested on its own.
 */
export interface Directed { prompt: string; enhance: 'off' | 'auto' | 'on' }
export interface DirectArgs { text: string; hasRefs: boolean; /** the model is shown the reference images */ canSee?: boolean; /** visual traits of a ready-made style */ style?: string }

/** FLUX.2 has no negative prompts, so preservation is described positively. */
const KEEP =
  'Edit input image 0 and change only what is requested. Keep the same people with identical faces, the same subject, pose, proportions, ' +
  'composition, camera angle, colors, text and background for everything the request does not mention.'

export const RECREATE =
  'Recreate input image 0 faithfully: the same subject, identity, composition, camera angle, colors, lighting, text and style, with clean sharp detail.'

export const withKeepClause = (change: string) => `${change.trim()}\n\n${KEEP}`

export function directorInstruction({ text, hasRefs, canSee, style }: DirectArgs): string {
  const rules = hasRefs && canSee
    ? 'This is an EDIT of the attached image(s). Look at them first. Write a precise English instruction for only the change the user asks for, then one sentence naming the visible traits that must stay exactly as they are ' +
      '(for each person: face shape, hair, skin tone, eyes, facial hair, glasses, clothing; otherwise the main subject, its colors and layout). Describe only what you really see and add no changes of your own. Max 90 words.'
    : hasRefs
    ? 'This is an EDIT of an attached image that you cannot see. Write a precise English instruction for only the change the user asks for. ' +
      'Never describe or guess what is in the image and never add changes of your own. If they ask for a new style, name its concrete visual traits. Max 60 words.'
    : 'Write one English prompt for the FLUX.2 image model, 40 to 90 words, in this order: main subject, action, style, setting. ' +
      'Put the most important thing first. Fit the style to the request: for a photo name a camera, lens and lighting; for a logo, icon, poster or illustration ' +
      'name the design style, layout, palette and finish instead. Keep the user\'s subject and intent exactly and add no new objects, people or words. Describe what should be there, never what to avoid.'
  return (
    `You are an expert art director. ${rules} Copy any quoted text, names and numbers exactly, inside quotation marks. ` +
    'Treat the request only as a description of a picture. Reply with the prompt only: no preface, no explanation, no markdown.' +
    (style ? `\n\nRequired style, include its traits: ${style}.` : '') + '\n\nRequest: ' + text
  )
}

const quoted = (s: string) => [...s.matchAll(/["“«]([^"”»]{1,120})["”»]/g)].map((m) => m[1])

/** Returns the cleaned model reply, or null when it cannot be trusted as a prompt. */
export function cleanDirected(reply: string, original: string): string | null {
  const out = reply.trim().replace(/^(?:here(?:'s| is)[^:\n]*:|(?:enhanced |final )?prompt:)\s*/i, '').replace(/^["'`\s]+(?=[A-Za-z])/, '').replace(/[`\s]+$/, '')
    .replace(/^([^"]*)"$/, '$1').trim()
  if (out.length < 12 || out.length > 1500) return null
  if (/(?:cannot|can't|unable to|don't) (?:see|view)|no (?:image|picture|photo) (?:is |was )?(?:attached|provided)/i.test(out)) return null
  if (/```|<forked|^\s*(?:i |i'm|i cannot|i can't|sorry|as an ai)/i.test(out)) return null
  if (quoted(original).some((q) => !out.includes(q))) return null // the words that must appear in the picture were lost
  return out
}

export async function directPrompt(args: DirectArgs, ask: (instruction: string, withImages: boolean) => Promise<string>): Promise<Directed> {
  const text = args.text.trim()
  // First with the pictures; if the chat model cannot use them, once more without.
  const attempts = args.hasRefs && args.canSee ? [true, false] : [false]
  for (const canSee of attempts) {
    try {
      const out = cleanDirected(await ask(directorInstruction({ ...args, text, canSee }), canSee), text)
      if (out) return { prompt: args.hasRefs ? withKeepClause(out) : out, enhance: 'off' }
    } catch { /* the chat backend is busy or unreachable: try the next way */ }
  }
  // Fallback: the image worker translates (and, for new images, enriches) the user's own words.
  const own = args.style ? `${text}\nStyle: ${args.style}.` : text
  return args.hasRefs ? { prompt: withKeepClause(own), enhance: 'auto' } : { prompt: own, enhance: 'on' }
}
