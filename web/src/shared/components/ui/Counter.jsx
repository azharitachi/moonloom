// "812 / 4000" under long text boxes; appears once the writer is close to the limit.
export default function Counter({ value, max, always = false }) {
  const number = (value || '').length;
  if (!always && number < max * 0.7) return null;
  return (
    <span className={`counter${number >= max ? ' full' : ''}`} aria-live="polite">
      {number.toLocaleString()} / {max.toLocaleString()}
    </span>
  );
}
