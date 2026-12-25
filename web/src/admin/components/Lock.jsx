// Shows part of a form as read-only when the person has no permission to change it (the server refuses the change too).
export default function Lock({ locked, children }) {
  return locked ? (
    <fieldset disabled className="lock">
      {children}
    </fieldset>
  ) : (
    children
  );
}
