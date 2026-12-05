import type { LucideIcon } from 'lucide-react'
import type { Portrait } from '@shared/entityMedia'
import { cx } from '../../lib/cx'
import { mediaUrl } from '../../lib/mediaUrls'

/**
 * A round portrait, cropped around the entity's focus point. Without one (or
 * when its file is missing) it shows the fallback icon in the template's
 * colour, so rows and headers keep their shape either way.
 */
export function Avatar({
  portrait,
  size,
  icon: Icon,
  color,
  className,
  title
}: {
  portrait: Portrait | null
  size: number
  icon?: LucideIcon
  color?: string
  className?: string
  title?: string
}) {
  const url = mediaUrl(portrait?.item)
  if (url && portrait) {
    return (
      <img
        src={url}
        alt=""
        title={title}
        draggable={false}
        width={size}
        height={size}
        className={cx('shrink-0 select-none rounded-full object-cover ring-1 ring-black/30', className)}
        style={{ width: size, height: size, objectPosition: `${portrait.focus.x * 100}% ${portrait.focus.y * 100}%` }}
      />
    )
  }
  if (!Icon) return null
  return <Icon size={Math.round(size * 0.9)} strokeWidth={1.8} className={cx('shrink-0', className)} style={color ? { color } : undefined} />
}
