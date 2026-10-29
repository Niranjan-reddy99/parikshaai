import { useEffect, useState, type ImgHTMLAttributes } from 'react';
import { API_BASE } from '../../lib/api';

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt' | 'crossOrigin' | 'onError'> & {
  slug: string; title: string;
};

/** Only the public sample cover is requested, with CORS and no credentials. */
export function MagazineCover({ slug, title, ...props }: Props) {
  const [fallback, setFallback] = useState(false);
  useEffect(() => setFallback(false), [slug]);
  return <img {...props} src={fallback ? '/study-material/magazine-cover.svg' : `${API_BASE}/magazines/${encodeURIComponent(slug)}/sample/1?thumbnail=true`}
    alt={`Cover of ${title}`} crossOrigin={fallback ? undefined : 'anonymous'} onError={() => setFallback(true)} />;
}
