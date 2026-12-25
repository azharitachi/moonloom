// A titled card used by every Appearance section.
export default function Section({ title, hint, children }) {
  return (
    <section className="card stack ap-section">
      <div>
        <h2 className="card-title" style={{ marginBottom: 2 }}>
          {title}
        </h2>
        {hint && <p className="muted">{hint}</p>}
      </div>
      {children}
    </section>
  );
}
