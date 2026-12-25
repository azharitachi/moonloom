import { useCallback, useEffect, useState } from 'react';
import { catalogApi } from '../../../shared/api/catalogApi.js';
import { formatDate } from '../../../shared/lib/format.js';
import Button from '../../../shared/components/ui/Button.jsx';
import Select from '../../../shared/components/ui/Select.jsx';
import Sheet from '../../../shared/components/ui/Sheet.jsx';
import { useToast } from '../../../shared/components/ui/Toast.jsx';
import ReviewForm from './ReviewForm.jsx';
import Stars from './Stars.jsx';

const SORTS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'highest', label: 'Highest rated' },
  { value: 'lowest', label: 'Lowest rated' },
];

// The average, how many gave each star, and the reviews themselves, with a button that opens the form in a side panel.
export default function Reviews({ slug, summary, onSummary }) {
  const toast = useToast();
  const [sort, setSort] = useState('newest');
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [writing, setWriting] = useState(false);

  const load = useCallback(
    async (order, number) => {
      setLoading(true);
      try {
        const data = await catalogApi.reviews(slug, { sort: order, page: number });
        setItems((before) => (number === 1 ? data.items : [...before, ...data.items]));
        setPage(number);
        setMore(data.hasMore);
        onSummary(data.summary);
      } finally {
        setLoading(false);
      }
    },
    [slug, onSummary],
  );
  useEffect(() => {
    load(sort, 1);
  }, [sort, load]);

  const posted = () => {
    setWriting(false);
    toast('Thanks! Your review is on the page.');
    if (sort === 'newest') load('newest', 1);
    else setSort('newest');
  };

  return (
    <section className="reviews" id="reviews" data-testid="reviews">
      <h2>Customer reviews</h2>
      <div className="reviews-top">
        <div className="reviews-score">
          {summary.count ? (
            <>
              <strong data-testid="review-average">{summary.average.toFixed(1)}</strong>
              <Stars value={summary.average} />
              <span className="muted">
                Based on {summary.count} review{summary.count === 1 ? '' : 's'}
              </span>
            </>
          ) : (
            <span className="muted">No reviews yet. Be the first to share what you think.</span>
          )}
        </div>
        {summary.count > 0 && (
          <ul className="reviews-bars" aria-label="Reviews by star rating">
            {[5, 4, 3, 2, 1].map((star) => (
              <li key={star}>
                <span>{star} ★</span>
                <span className="bar">
                  <i style={{ width: `${(summary.stars[star] / summary.count) * 100}%` }} />
                </span>
                <span className="muted">{summary.stars[star]}</span>
              </li>
            ))}
          </ul>
        )}
        <Button onClick={() => setWriting(true)} data-testid="write-review">
          Write a review
        </Button>
      </div>

      {summary.count > 1 && (
        <div className="reviews-sort">
          <Select value={sort} onChange={setSort} options={SORTS} compact label="Sort reviews" />
        </div>
      )}

      <ul className="review-list">
        {items.map((review) => (
          <li key={review.id} className="review" data-testid="review-item">
            <span className="review-avatar" aria-hidden="true">
              {review.author.trim().charAt(0).toUpperCase()}
            </span>
            <div>
              <div className="review-head">
                <b>{review.author}</b>
                {review.verified && <span className="tag-inline">Verified purchase</span>}
              </div>
              <div className="review-meta">
                <Stars value={review.rating} />
                <span className="muted">{formatDate(review.created_at)}</span>
              </div>
              <p>{review.comment}</p>
            </div>
          </li>
        ))}
      </ul>
      {more && (
        <Button variant="ghost" disabled={loading} onClick={() => load(sort, page + 1)}>
          Show more reviews
        </Button>
      )}

      <Sheet
        open={writing}
        onClose={() => setWriting(false)}
        title="Write a review"
        variant="drawer"
        footer={
          <Button type="submit" form="review-form" className="grow">
            Post review
          </Button>
        }
      >
        <ReviewForm slug={slug} onDone={posted} />
      </Sheet>
    </section>
  );
}
