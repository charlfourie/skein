import { Volume2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { availableVoices, canSpeak, NARRATION, speak, useVoices, voiceFor } from '../../store/voices'
import { IconButton } from './IconButton'

/** The browser's voices, kept up to date (most browsers load them a moment after the page). */
export function useVoiceList(): SpeechSynthesisVoice[] {
  const [voices, setVoices] = useState(availableVoices)
  useEffect(() => {
    if (!canSpeak()) return
    const update = () => setVoices(availableVoices())
    speechSynthesis.addEventListener('voiceschanged', update)
    update()
    return () => speechSynthesis.removeEventListener('voiceschanged', update)
  }, [])
  return voices
}

/**
 * Which voice reads a character (or narration) in voice preview, how fast and
 * how high, with a button to hear a sample. A setting on this computer only.
 */
export function VoicePicker({ projectId, characterId, sample }: { projectId: string; characterId: string | null; sample: string }) {
  const voices = useVoiceList()
  useVoices((s) => s.choices) // re-render when a choice changes
  const setChoice = useVoices((s) => s.setChoice)
  if (!canSpeak()) return <p className="text-2xs text-faint">This browser can’t read text aloud.</p>
  const key = characterId ?? NARRATION
  const choice = voiceFor(projectId, characterId)
  const slider = (label: string, value: number, min: number, max: number, onChange: (v: number) => void) => (
    <label className="flex items-center gap-2 text-2xs text-muted">
      <span className="w-9 shrink-0">{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={0.05}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1 min-w-0 flex-1 accent-[rgb(var(--c-accent))]"
      />
      <span className="w-8 shrink-0 text-right tabular-nums">{value.toFixed(2).replace(/\.?0+$/, '')}×</span>
    </label>
  )
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <select
          value={choice.voice}
          onChange={(e) => setChoice(projectId, key, { voice: e.target.value })}
          aria-label="Voice"
          className="h-7 min-w-0 flex-1 rounded-md border border-line bg-bg px-2 text-xs text-fg outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          <option value="">The browser’s default voice</option>
          {voices.map((v) => (
            <option key={v.voiceURI} value={v.voiceURI}>
              {v.name} ({v.lang})
            </option>
          ))}
        </select>
        <IconButton icon={Volume2} label="Hear it" size="sm" onClick={() => speak(projectId, characterId, sample)} />
      </div>
      {slider('Speed', choice.rate, 0.5, 2, (rate) => setChoice(projectId, key, { rate }))}
      {slider('Pitch', choice.pitch, 0.5, 1.5, (pitch) => setChoice(projectId, key, { pitch }))}
    </div>
  )
}
