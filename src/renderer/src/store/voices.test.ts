import { describe, expect, it } from 'vitest'
import { spokenText, voiceFor } from './voices'

describe('voice preview', () => {
  it('reads placeholders as their last part and tidies spacing', () => {
    expect(spokenText('You’ve got {Player.Coins} coins,\n  {Player.Name}.')).toBe('You’ve got Coins coins, Name.')
    expect(spokenText('   ')).toBe('')
  })
  it('falls back to the default voice at normal speed and pitch', () => {
    expect(voiceFor('no-such-project', 'nobody')).toEqual({ voice: '', rate: 1, pitch: 1 })
  })
})
