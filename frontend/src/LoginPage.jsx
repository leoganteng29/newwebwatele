import { useState } from 'react';
import { LoaderCircle, LockKeyhole, UserRound } from 'lucide-react';
import './LoginPage.css';

export default function LoginPage({ submit, devSubmit, busy }) {
  const [lit, setLit] = useState(false);
  const [showDev, setShowDev] = useState(false);

  return (
    <div className="login-page">
      <div className="login-container">
        <button
          type="button"
          className={`lamp-switch ${lit ? 'is-lit' : ''}`}
          onClick={() => setLit((value) => !value)}
          aria-pressed={lit}
          aria-label="Tarik tali lampu"
        >
          <span className="lamp-cord" aria-hidden="true" />
          <span className="lamp" aria-hidden="true" />
          <span className="lamp-beam" aria-hidden="true" />
        </button>

        <h2>Welcome Back.</h2>
        <p className="login-sub">Pull the cord to illuminate your path</p>

        <form onSubmit={submit} className="login-form">
          <label>
            <span>USERNAME</span>
            <div className="login-input">
              <UserRound size={17} aria-hidden="true" />
              <input name="username" type="text" placeholder="Username" autoComplete="username" required />
            </div>
          </label>
          <label>
            <span>PASSWORD</span>
            <div className="login-input">
              <LockKeyhole size={17} aria-hidden="true" />
              <input name="key" type="password" placeholder="License key" autoComplete="current-password" required />
            </div>
          </label>
          <button type="submit" className="login-button" disabled={busy}>
            {busy && <LoaderCircle size={18} className="login-spin" aria-hidden="true" />}
            {busy ? 'Memproses...' : 'Login'}
          </button>
        </form>

        <button type="button" className="dev-toggle" onClick={() => setShowDev((value) => !value)} aria-expanded={showDev}>
          Developer login
        </button>

        {showDev && (
          <form onSubmit={devSubmit} className="login-form dev-form">
            <label>
              <span>DEVELOPER KEY</span>
              <div className="login-input">
                <LockKeyhole size={17} aria-hidden="true" />
                <input name="devKey" type="password" placeholder="Developer key" autoComplete="off" required />
              </div>
            </label>
            <button type="submit" className="login-button" disabled={busy}>Masuk developer</button>
          </form>
        )}
      </div>
    </div>
  );
}
