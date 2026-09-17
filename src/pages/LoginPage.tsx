import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { BrandMark } from '../components/icons';
import { useAuth } from '../context/AuthContext';

/**
 * The design's three monospace items are counts — "3 services", "2 policies". Nothing here
 * is authenticated, so those numbers cannot be known for the tenant signing in, and inventing
 * them would put a falsehood on the first screen anyone sees. Same rhythm, no false claims.
 */
const marks = ['Escalation policies', 'On-call rota', 'Audited timeline'];

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      navigate('/overview');
    } catch {
      setError('Invalid email or password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-page">
      <aside className="login-hero">
        <div className="brand">
          <BrandMark />
          <span className="brand-name login-hero-brand">AlertHub</span>
        </div>

        <div className="login-hero-copy">
          <span className="login-eyebrow">Incident response</span>
          <h1 className="login-headline">Every page reaches a person. Every gap is visible.</h1>
          <p className="login-blurb">
            Services, escalation tiers and on-call shifts in one console — so a tier that would
            reach nobody is caught before the alert does.
          </p>
        </div>

        <div className="login-marks">
          {marks.map((mark) => (
            <span key={mark}>{mark}</span>
          ))}
        </div>
      </aside>

      <div className="login-panel">
        <form className="login-form" onSubmit={handleSubmit}>
          <div className="login-form-head">
            <h2 className="login-title">Sign in</h2>
            <p className="login-sub">Use your AlertHub workspace account.</p>
          </div>

          <div className="login-fields">
            <label>
              Email
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
              />
            </label>
            <label>
              Password
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>
          </div>

          {error && <p className="error-text">{error}</p>}

          <button type="submit" className="login-submit" disabled={submitting}>
            {submitting ? 'Signing in...' : 'Sign in'}
          </button>

          <p className="login-foot">
            Trouble signing in? Ask a workspace admin to reset your access.
          </p>
        </form>
      </div>
    </div>
  );
}
