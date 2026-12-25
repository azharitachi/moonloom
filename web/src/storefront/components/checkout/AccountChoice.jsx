import { useState } from 'react';
import { Link } from 'react-router-dom';
import Field from '../../../shared/components/ui/Field.jsx';
import Segmented from '../../../shared/components/ui/Segmented.jsx';
import { LIMITS as limits } from '../../../shared/lib/limits.js';

// Guests choose: order as guest, or save their details with a new account.
export default function AccountChoice({ form, set }) {
  const [show, setShow] = useState(false);
  return (
    <section className="card form-grid">
      <h2 className="card-title">How would you like to order?</h2>
      <Segmented
        value={form.createAccount ? 'account' : 'guest'}
        onChange={(value) => set({ createAccount: value === 'account' })}
        options={[
          { value: 'guest', label: 'Guest checkout' },
          { value: 'account', label: 'Create account' },
        ]}
      />
      {form.createAccount ? (
        <Field
          label="Choose a password"
          maxLength={limits.password.max}
          type={show ? 'text' : 'password'}
          minLength={8}
          required
          autoComplete="new-password"
          hint="At least 8 characters. Your email above becomes your login."
          value={form.password}
          onChange={(event) => set({ password: event.target.value })}
        />
      ) : (
        <p className="muted">No account needed. You can still create one later.</p>
      )}
      {form.createAccount && (
        <label className="check">
          <input
            type="checkbox"
            checked={show}
            onChange={(event) => setShow(event.target.checked)}
          />{' '}
          Show password
        </label>
      )}
      <p className="muted">
        Already have an account?{' '}
        <Link className="link" to="/login?next=/checkout">
          Log in
        </Link>
      </p>
    </section>
  );
}
