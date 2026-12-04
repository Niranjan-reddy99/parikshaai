import { useState, type CSSProperties } from 'react';
import { avatarById, avatarIdFromUrl, avatarSrc, initialsOf, letterColour } from '../../lib/avatars';
import './avatar.css';

export type AvatarMotion = 'none' | 'idle' | 'cheer';

interface AvatarProps {
  /** A picture URL: one of our avatars (/avatars/<id>.webp) or a photo. */
  src?: string | null;
  /** An avatar id, when known (takes priority over src). */
  avatarId?: string | null;
  /** Used for the letter placeholder and the accessible name. */
  name?: string | null;
  size?: number;
  /** 'idle' blinks and breathes; 'cheer' bounces once; both stop for reduced motion. */
  motion?: AvatarMotion;
  /** Coloured ring around the picture (e.g. the student's own row). */
  ring?: string;
  /** Read out by screen readers; leave empty when a name is shown next to it. */
  label?: string;
  className?: string;
  style?: CSSProperties;
}

/**
 * A student's picture everywhere in ParikshaGPT: an illustrated avatar that blinks
 * now and then, their Google photo, or their initials on a colour.
 */
export function Avatar({ src, avatarId, name, size = 36, motion = 'none', ring, label, className = '', style }: AvatarProps) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const def = avatarById(avatarId) ?? avatarById(avatarIdFromUrl(src));
  const box: CSSProperties = {
    width: size, height: size, ...(ring ? { boxShadow: `0 0 0 2px var(--pg-avatar-gap, #fff), 0 0 0 ${size >= 60 ? 4 : 3.5}px ${ring}` } : null), ...style,
  };
  const a11y = label ? { role: 'img' as const, 'aria-label': label } : { 'aria-hidden': true as const };
  const classes = `pg-avatar pg-avatar--${motion} ${className}`.trim();

  if (def) {
    return (
      <span className={classes} style={{ ...box, background: def.tint }} {...a11y}>
        <svg viewBox="0 0 100 100" width="100%" height="100%" className="pg-avatar-art" aria-hidden="true">
          <image href={avatarSrc(def.id)} width="100" height="100" />
          {motion !== 'none' && (
            <g className="pg-avatar-lids">
              {[def.eyes.left, def.eyes.right].map(([x, y], i) => (
                <g key={i}>
                  <ellipse cx={x} cy={y} rx="6.8" ry="4.2" fill={def.eyes.tone} />
                  <path d={`M${x - 5.5} ${y}q5.5 3 11 0`} stroke="#54382b" strokeWidth=".9" fill="none" strokeLinecap="round" />
                </g>
              ))}
            </g>
          )}
        </svg>
      </span>
    );
  }

  if (src && !photoFailed) {
    return (
      <span className={classes} style={box} {...a11y}>
        <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setPhotoFailed(true)} />
      </span>
    );
  }

  return (
    <span className={`${classes} pg-avatar-letters`} style={{ ...box, background: letterColour(name), fontSize: Math.round(size * 0.38) }} {...a11y}>
      {initialsOf(name)}
    </span>
  );
}
