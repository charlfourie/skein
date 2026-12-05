import { motion, Reorder } from 'framer-motion'
import { ImageOff, ImagePlus, Plus, Upload, UserRound, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ClipboardEvent, type DragEvent, type PointerEvent } from 'react'
import type { Entity, MediaItem, Project } from '@shared/schema'
import { cx } from '../../lib/cx'
import { IMAGE_ACCEPT, imageFiles, importImages } from '../../lib/imageImport'
import { mediaUrl } from '../../lib/mediaUrls'
import { toast } from '../../lib/toast'
import {
  addEntityImages,
  clearPortrait,
  makeEntityPortrait,
  removeEntityImage,
  renameMedia,
  reorderEntityImages,
  setPortraitFocus
} from '../../store/ops'
import { IconButton } from '../ui/IconButton'
import { TextInput } from '../ui/fields'

const PORTRAIT = 144
const THUMB = 96

/**
 * The entity sheet's pictures: a portrait (drag inside it to choose what stays
 * in view when it's cropped) and a strip of further images with captions.
 * Images can be dropped, pasted into a focused slot, or picked from disk.
 */
export function EntityImages({ project, entity }: { project: Project; entity: Entity }) {
  const add = useCallback(
    async (files: File[], slot: 'portrait' | 'images') => {
      if (!files.length) return
      const { items, skipped } = await importImages(slot === 'portrait' ? files.slice(0, 1) : files)
      if (skipped.length) toast.warn(`Skipped ${skipped.join(', ')}`, 'Skein can use PNG, JPEG, WebP and GIF images.')
      addEntityImages(entity.id, items, slot)
    },
    [entity.id]
  )

  const portrait = entity.portraitId ? project.media?.[entity.portraitId] : undefined
  return (
    <section className="mt-6">
      <h2 className="mb-2 text-2xs font-semibold uppercase tracking-wider text-faint">Portrait and images</h2>
      <div className="flex items-start gap-4">
        <PortraitSlot entity={entity} item={portrait} onFiles={(f) => void add(f, 'portrait')} />
        <ImageStrip project={project} entity={entity} onFiles={(f) => void add(f, 'images')} />
      </div>
    </section>
  )
}

/** Drop and paste handling shared by every slot. */
function useImageTarget(onFiles: (files: File[]) => void) {
  const [over, setOver] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const handlers = {
    onDragOver: (e: DragEvent) => {
      if (![...e.dataTransfer.types].includes('Files')) return
      e.preventDefault()
      e.dataTransfer.dropEffect = 'copy'
      setOver(true)
    },
    onDragLeave: () => setOver(false),
    onDrop: (e: DragEvent) => {
      const files = imageFiles(e.dataTransfer)
      setOver(false)
      if (![...e.dataTransfer.types].includes('Files')) return
      e.preventDefault()
      if (files.length) onFiles(files)
      else toast.warn("That isn't an image", 'Skein can use PNG, JPEG, WebP and GIF images.')
    },
    onPaste: (e: ClipboardEvent) => {
      const files = imageFiles(e.clipboardData)
      if (!files.length) return
      e.preventDefault()
      onFiles(files)
    }
  }
  const picker = (multiple: boolean) => (
    <input
      ref={input}
      type="file"
      accept={IMAGE_ACCEPT}
      multiple={multiple}
      hidden
      onChange={(e) => {
        const files = [...(e.target.files ?? [])]
        e.target.value = ''
        if (files.length) onFiles(files)
      }}
    />
  )
  return { over, handlers, browse: () => input.current?.click(), picker }
}

function PortraitSlot({ entity, item, onFiles }: { entity: Entity; item: MediaItem | undefined; onFiles(files: File[]): void }) {
  const { over, handlers, browse, picker } = useImageTarget(onFiles)
  const url = mediaUrl(item)
  const saved = entity.portraitFocus ?? { x: 0.5, y: 0.5 }
  const [focus, setFocus] = useState(saved)
  useEffect(() => setFocus(entity.portraitFocus ?? { x: 0.5, y: 0.5 }), [entity.portraitFocus, entity.portraitId])
  const drag = useRef<{ x: number; y: number; start: { x: number; y: number } } | null>(null)

  // How far the cropped image reaches past the square on each side, in pixels.
  const scale = item && item.width && item.height ? Math.max(PORTRAIT / item.width, PORTRAIT / item.height) : 1
  const spare = { x: item ? item.width * scale - PORTRAIT : 0, y: item ? item.height * scale - PORTRAIT : 0 }
  const canPan = spare.x > 1 || spare.y > 1

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!url || !canPan || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, y: e.clientY, start: focus }
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    // Dragging moves the picture with the pointer, so the focus moves the other way.
    const clamp = (n: number) => Math.min(1, Math.max(0, n))
    setFocus({
      x: spare.x > 1 ? clamp(d.start.x - (e.clientX - d.x) / spare.x) : d.start.x,
      y: spare.y > 1 ? clamp(d.start.y - (e.clientY - d.y) / spare.y) : d.start.y
    })
  }
  const onPointerUp = () => {
    if (!drag.current) return
    drag.current = null
    setPortraitFocus(entity.id, focus)
  }

  return (
    <div className="flex shrink-0 flex-col items-center gap-1.5">
      <div
        tabIndex={0}
        role="group"
        aria-label={item ? `Portrait: ${item.name}. Drop or paste an image to replace it.` : 'Portrait. Drop or paste an image, or press Enter to browse.'}
        {...handlers}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && e.target === e.currentTarget) browse()
          if ((e.key === 'Delete' || e.key === 'Backspace') && e.target === e.currentTarget && item) clearPortrait(entity.id)
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        style={{ width: PORTRAIT, height: PORTRAIT }}
        className={cx(
          'group relative overflow-hidden rounded-xl outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-accent/60',
          item ? 'border border-line bg-bg' : 'border border-dashed border-line bg-panel/50',
          over && 'ring-2 ring-accent',
          url && canPan && 'cursor-grab active:cursor-grabbing'
        )}
      >
        {url ? (
          <img
            src={url}
            alt={item?.name ?? ''}
            draggable={false}
            className="pointer-events-none h-full w-full select-none object-cover"
            style={{ objectPosition: `${focus.x * 100}% ${focus.y * 100}%` }}
          />
        ) : item ? (
          <Missing item={item} />
        ) : (
          <button
            type="button"
            tabIndex={-1}
            onClick={browse}
            className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-3 text-center text-faint transition-colors hover:text-muted"
          >
            <ImagePlus size={22} strokeWidth={1.5} />
            <span className="text-2xs leading-snug">Drop, paste or browse for a portrait</span>
          </button>
        )}
        {item && (
          <div className="absolute right-1 top-1 flex gap-0.5 rounded-md bg-bg/80 opacity-0 backdrop-blur transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
            <IconButton icon={Upload} label="Replace portrait" size="sm" onPointerDown={(e) => e.stopPropagation()} onClick={browse} />
            <IconButton icon={X} label="Remove portrait" size="sm" tone="danger" onPointerDown={(e) => e.stopPropagation()} onClick={() => clearPortrait(entity.id)} />
          </div>
        )}
        {picker(false)}
      </div>
      <p className="h-3 text-2xs text-faint">{url && canPan ? 'Drag to choose what shows' : item ? item.name : ''}</p>
    </div>
  )
}

function ImageStrip({ project, entity, onFiles }: { project: Project; entity: Entity; onFiles(files: File[]): void }) {
  const { over, handlers, browse, picker } = useImageTarget(onFiles)
  const ids = (entity.imageIds ?? []).filter((id) => project.media?.[id])

  // Local order while dragging; committed as one undo step when the drag ends.
  const [order, setOrder] = useState(ids)
  const key = ids.join(',')
  useEffect(() => setOrder(key ? key.split(',') : []), [key])
  const orderRef = useRef(order)
  orderRef.current = order
  const commit = () => {
    if (orderRef.current.join(',') !== key) reorderEntityImages(entity.id, orderRef.current)
  }

  return (
    <div {...handlers} className={cx('min-w-0 flex-1 rounded-xl p-1 transition-shadow', over && 'ring-2 ring-accent')}>
      <div className="overflow-x-auto pb-1">
        <Reorder.Group as="ul" axis="x" values={order} onReorder={setOrder} className="flex w-max gap-3">
            {order.map((id) => {
              const item = project.media?.[id]
              if (!item) return null
              return (
                <Reorder.Item
                  key={id}
                  value={id}
                  onDragEnd={commit}
                  className="flex flex-col gap-1"
                  style={{ width: THUMB }}
                >
                  <div
                    className="group relative cursor-grab overflow-hidden rounded-lg border border-line bg-bg active:cursor-grabbing"
                    style={{ width: THUMB, height: THUMB }}
                  >
                    <Thumb item={item} />
                    <div className="absolute right-1 top-1 flex gap-0.5 rounded-md bg-bg/80 opacity-0 backdrop-blur transition-opacity group-hover:opacity-100 group-focus-within:opacity-100">
                      <IconButton
                        icon={UserRound}
                        label="Use as portrait"
                        size="sm"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => makeEntityPortrait(entity.id, id)}
                      />
                      <IconButton
                        icon={X}
                        label="Remove image"
                        size="sm"
                        tone="danger"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => removeEntityImage(entity.id, id)}
                      />
                    </div>
                  </div>
                  <TextInput value={item.name} required onCommit={(name) => renameMedia(id, name)} className="h-6 px-1.5 text-2xs" />
                </Reorder.Item>
              )
            })}
          <motion.li layout="position">
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={browse}
              onPaste={handlers.onPaste}
              aria-label="Add images. Drop or paste images here, or press Enter to browse."
              style={{ width: THUMB, height: THUMB }}
              className="flex flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-line bg-panel/50 px-2 text-center text-faint transition-colors hover:border-accent/50 hover:text-muted focus-visible:ring-2 focus-visible:ring-accent/60"
            >
              <Plus size={18} strokeWidth={1.6} />
              <span className="text-2xs leading-snug">{order.length ? 'Add images' : 'Concept art, references'}</span>
            </motion.button>
          </motion.li>
        </Reorder.Group>
      </div>
      {picker(true)}
    </div>
  )
}

function Thumb({ item }: { item: MediaItem }) {
  const url = mediaUrl(item)
  if (!url) return <Missing item={item} />
  return <img src={url} alt={item.name} draggable={false} className="pointer-events-none h-full w-full select-none object-cover" />
}

/** The entry is there but its bytes aren't (a media file nobody committed). */
function Missing({ item }: { item: MediaItem }) {
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-warn/[0.06] px-2 text-center text-warn" title={`${item.file} is missing`}>
      <ImageOff size={18} strokeWidth={1.6} />
      <span className="text-2xs leading-snug">File missing</span>
    </div>
  )
}
