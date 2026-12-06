/**
 * Voice preview: hearing lines read aloud with the browser's own speech.
 *
 * Which voice reads each character is a setting on this computer, not in the
 * project: the voices on offer differ from machine to machine and browser to
 * browser, so a choice made on one wouldn't mean anything on another. Kept in
 * localStorage per project and character, with a voice for narration too.
 */
import { create } from 'zustand'

export interface VoiceChoice {
  /** SpeechSynthesisVoice.voiceURI; empty for the browser's default voice. */
  voice: string
  /** 0.5 (slow) to 2 (fast); 1 is normal. */
  rate: number
  /** 0.5 (low) to 1.5 (high); 1 is normal. */
  pitch: number
}

const KEY = 'skein.voices'
/** The key for lines with no speaker. */
export const NARRATION = '_narration'

type Stored = Record<string, Record<string, VoiceChoice>> // project id → character id → choice

interface VoiceState {
  choices: Stored
  /** Read each line aloud in Play as it appears (this computer only). */
  readAloud: boolean
  setChoice(projectId: string, characterId: string, choice: Partial<VoiceChoice>): void
  setReadAloud(on: boolean): void
}

function load(): { choices: Stored; readAloud: boolean } {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { choices?: Stored; readAloud?: boolean }
    return { choices: raw.choices ?? {}, readAloud: raw.readAloud ?? false }
  } catch {
    return { choices: {}, readAloud: false }
  }
}

export const useVoices = create<VoiceState>((set, get) => ({
  ...(typeof localStorage !== 'undefined' ? load() : { choices: {}, readAloud: false }),
  setChoice(projectId, characterId, choice) {
    const current = get().choices[projectId]?.[characterId] ?? { voice: '', rate: 1, pitch: 1 }
    const choices = { ...get().choices, [projectId]: { ...get().choices[projectId], [characterId]: { ...current, ...choice } } }
    set({ choices })
    save()
  },
  setReadAloud(readAloud) {
    set({ readAloud })
    if (!readAloud) stopSpeaking()
    save()
  }
}))

function save(): void {
  const { choices, readAloud } = useVoices.getState()
  try {
    localStorage.setItem(KEY, JSON.stringify({ choices, readAloud }))
  } catch {
    // Storage full or blocked: the choice lasts for this visit.
  }
}

/** Whether this browser can speak at all. */
export const canSpeak = (): boolean => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined'

/** The voices this browser offers, best first: the page's language, then the rest, by name. */
export function availableVoices(): SpeechSynthesisVoice[] {
  if (!canSpeak()) return []
  const lang = (navigator.language || 'en').slice(0, 2).toLowerCase()
  return [...speechSynthesis.getVoices()].sort(
    (a, b) => Number(b.lang.toLowerCase().startsWith(lang)) - Number(a.lang.toLowerCase().startsWith(lang)) || a.name.localeCompare(b.name)
  )
}

/** A character's voice settings (or narration's), with defaults when none were chosen. */
export function voiceFor(projectId: string, characterId: string | null): VoiceChoice {
  return useVoices.getState().choices[projectId]?.[characterId ?? NARRATION] ?? { voice: '', rate: 1, pitch: 1 }
}

/** What's spoken: placeholders like {Player.Coins} read as their last part ("Coins"); markup-ish brackets dropped. */
export function spokenText(text: string): string {
  return text
    .replace(/\{([^{}]*)\}/g, (_, inner: string) => inner.split('.').pop() ?? '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Read a line aloud in a character's voice, stopping whatever was being read. */
export function speak(projectId: string, characterId: string | null, text: string): void {
  if (!canSpeak()) return
  const words = spokenText(text)
  speechSynthesis.cancel()
  if (!words) return
  const choice = voiceFor(projectId, characterId)
  const utterance = new SpeechSynthesisUtterance(words)
  const voice = choice.voice ? speechSynthesis.getVoices().find((v) => v.voiceURI === choice.voice) : undefined
  if (voice) {
    utterance.voice = voice
    utterance.lang = voice.lang
  }
  utterance.rate = choice.rate
  utterance.pitch = choice.pitch
  speechSynthesis.speak(utterance)
}

export function stopSpeaking(): void {
  if (canSpeak()) speechSynthesis.cancel()
}
