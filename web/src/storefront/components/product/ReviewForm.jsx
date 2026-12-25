import { useState } from 'react';
import { useAuth } from '../../../shared/context/AuthContext.jsx';
import { catalogApi } from '../../../shared/api/catalogApi.js';
import Field from '../../../shared/components/ui/Field.jsx';
import { ErrorMessage } from '../../../shared/components/ui/Feedback.jsx';
import { StarPicker } from './Stars.jsx';

// The review form (it opens in a side panel). A signed-in shopper's name comes from the account; a guest types one.
export default function ReviewForm({ slug, onDone }) {
  const { user } = useAuth();
  const [name, setName] = useState('');
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setError('');
    if (!rating) return setError('Choose a star rating.');
    setBusy(true);
    try {
      await catalogApi.review(slug, { name, rating, comment });
      onDone();
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form id="review-form" className="stack" style={{ gap: 16 }} onSubmit={submit} noValidate>
      {user ? (
        <p className="muted">
          Posting as <b>{user.name}</b>.
        </p>
      ) : (
        <Field
          label="Your name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={40}
          required
          hint="Shown with your review. Sign in to use your account name."
        />
      )}
      <div className="field">
        <span className="field-label">
          Rating <b className="req"> *</b>
        </span>
        <StarPicker value={rating} onChange={setRating} />
      </div>
      <Field label="Your review" icon={false} required>
        <textarea
          rows={6}
          value={comment}
          maxLength={1000}
          placeholder="What did you like or dislike? How was the fit, quality or delivery?"
          onChange={(event) => setComment(event.target.value)}
        />
      </Field>
      <ErrorMessage message={error} />
    </form>
  );
}
