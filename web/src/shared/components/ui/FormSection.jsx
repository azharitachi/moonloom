// A titled block of a form. On desktop the explanation sits on the left and the fields on the right.
export default function FormSection({ title, description, aside, children, id }) {
  return (
    <section className="asec" id={id}>
      <div className="asec-intro">
        <h2>{title}</h2>
        {description && <p>{description}</p>}
        {aside}
      </div>
      <div className="asec-body">{children}</div>
    </section>
  );
}
