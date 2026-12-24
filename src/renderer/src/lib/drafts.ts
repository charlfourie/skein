import { useCallback, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'

/**
 * Text that is typed but not in the project yet.
 *
 * Fields commit on blur, so one edit is one undo step. But a field can go away,
 * or the project be read, before the blur: a shortcut leaves the cursor where it
 * is, and React reports no blur for a field it removes. So every field says here
 * when it holds something to commit, and whatever moves on (selecting something
 * else, saving, exporting, playing, closing) calls `flushDrafts` first.
 *
 * `useUnsent` is for boxes that only a button submits, such as a new comment:
 * flushing never sends those, it only keeps what was typed until you come back.
 */

export interface Draft {
  commit(): void
}

const drafts = new Set<Draft>()
const unsent = new Map<string, string>()
const listeners = new Set<() => void>()
const changed = () => listeners.forEach((cb) => cb())
const subscribe = (cb: () => void) => {
  listeners.add(cb)
  return () => void listeners.delete(cb)
}

export function addDraft(draft: Draft): void {
  if (drafts.has(draft)) return
  drafts.add(draft)
  changed()
}

/** Returns whether it was still waiting. */
export function dropDraft(draft: Draft): boolean {
  if (!drafts.delete(draft)) return false
  changed()
  return true
}

export const hasDrafts = (): boolean => drafts.size > 0

/** Commit everything typed so far, leaving the cursor where it is. */
export function flushDrafts(): void {
  // Dropped before it commits: committing can select something, which flushes again.
  for (const draft of [...drafts]) if (dropDraft(draft)) draft.commit()
}

const takeNew = (_typed: string, value: string) => value

/**
 * The text in a field that shows `value`, and its setter. When `value` changes
 * underneath (undo, a rename elsewhere), the field takes it in the same render.
 * An effect would be too late: for a moment the old text would look like
 * something typed, and a flush would write it back over the new value.
 */
export function useDraftText(value: string, take: (typed: string, value: string) => string = takeNew): [string, (text: string) => void] {
  const [text, setText] = useState(value)
  const [shown, setShown] = useState(value)
  if (value !== shown) {
    setShown(value)
    setText(take(text, value))
  }
  return [text, setText]
}

/**
 * Registers a field while `pending` (it holds something its `commit` would
 * change). Returns the commit to call on blur. If the field is removed first, it
 * is committed then.
 */
export function useDraft(pending: boolean, commit: () => void): () => void {
  const latest = useRef(commit)
  const [draft] = useState<Draft>(() => ({ commit: () => latest.current() }))
  // After every render, not only when `pending` changes: a flush takes the field off the list.
  useLayoutEffect(() => {
    latest.current = commit
    if (pending) addDraft(draft)
    else dropDraft(draft)
  })
  useLayoutEffect(
    () => () => {
      if (dropDraft(draft)) draft.commit()
    },
    [draft]
  )
  return useCallback(() => {
    dropDraft(draft)
    draft.commit()
  }, [draft])
}

/** Whether a field holds text that isn't in the project yet. */
export function useHasDrafts(): boolean {
  return useSyncExternalStore(subscribe, hasDrafts)
}

export function setUnsent(key: string, text: string): void {
  if ((unsent.get(key) ?? '') === text) return
  if (text.trim()) unsent.set(key, text)
  else unsent.delete(key)
  changed()
}

export const unsentText = (key: string): string => unsent.get(key) ?? ''
export const hasUnsent = (): boolean => unsent.size > 0

/** Like `useState('')`, but the text is still there when the box comes back. */
export function useUnsent(key: string): [string, (text: string) => void] {
  const [text, setText] = useState(() => unsentText(key))
  const set = useCallback(
    (next: string) => {
      setText(next)
      setUnsent(key, next)
    },
    [key]
  )
  return [text, set]
}

/** Whether something typed is waiting to be sent (see `useUnsent`). */
export function useHasUnsent(): boolean {
  return useSyncExternalStore(subscribe, hasUnsent)
}
