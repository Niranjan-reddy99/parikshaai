import { useEffect, useState, type CSSProperties } from 'react';
import { Quote, Star } from 'lucide-react';
import { fetchPublicReviews, type PublicReview } from '../../lib/reviews';
import '../../styles/play/reviews.css';

/* "What students say" on the landing page. Shows only real reviews that the student
   agreed to share AND an admin approved (GET /reviews/public). With none, the whole
   section stays hidden: we never fill it with made-up reviews. Class prefix: lnr-. */

const rise = (i: number) => ({ '--i': i } as CSSProperties);

export function StudentReviews() {
  const [reviews, setReviews] = useState<PublicReview[]>([]);

  useEffect(() => {
    let cancelled = false;
    fetchPublicReviews()
      .then((res) => { if (!cancelled) setReviews(res.reviews.filter((r) => r.body.trim())); })
      .catch(() => { /* no reviews shown if the server is unreachable */ });
    return () => { cancelled = true; };
  }, []);

  if (reviews.length === 0) return null;

  return (
    <section className="ln-section" id="reviews" aria-labelledby="ln-reviews-title">
      <div className="ln-inner">
        <div className="ln-head">
          <span className="ln-kicker">From students</span>
          <h2 id="ln-reviews-title">What aspirants say</h2>
          <p>Real reviews from students using ParikshaGPT, shared with their permission.</p>
        </div>
        <ul className="lnr-grid" data-count={Math.min(reviews.length, 3)}>
          {reviews.map((r, i) => (
            <li key={r.id} className="lnr-card" style={rise(i)}>
              <Quote size={22} className="lnr-quote" aria-hidden="true" />
              <div className="lnr-stars" aria-label={`${r.rating} out of 5`}>
                {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={15} data-on={n <= r.rating || undefined} aria-hidden="true" />)}
              </div>
              <blockquote>{r.body}</blockquote>
              <footer>
                <span className="lnr-avatar" aria-hidden="true">{(r.display_name || 'S').charAt(0).toUpperCase()}</span>
                <span><b>{r.display_name}</b>{r.exam && <small>{r.exam}</small>}</span>
              </footer>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
