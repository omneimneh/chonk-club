import { useState } from 'preact/hooks';
import { api, HttpError, type Session } from '../api';
import { Mascot } from '../components/Mascot';
import { SecretPicker } from '../components/SecretPicker';
import { toast } from '../components/ui';
import { formatCodeInput } from '../util';

const EMOJIS = ['🐱', '🦊', '🦛', '🐻', '🐧', '🐨', '🍩', '🥦', '🔥', '🐢', '🦄', '💪'];

interface Props {
  sessions: Session[];
  initialCode?: string;
  initialLink?: string;
  onSignedIn: (token: string, groupId: string) => Promise<void>;
  onOpen: (groupId: string) => void;
}

export function Welcome({ sessions, initialCode, initialLink, onSignedIn, onOpen }: Props) {
  const [mode, setMode] = useState<'join' | 'start' | 'link'>(initialLink ? 'link' : 'join');
  const [code, setCode] = useState(formatCodeInput(initialCode ?? ''));
  const [linkCode, setLinkCode] = useState(formatCodeInput(initialLink ?? ''));
  const [username, setUsername] = useState('');
  const [clubName, setClubName] = useState('');
  const [emoji, setEmoji] = useState('🐱');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [secret, setSecret] = useState<string[]>([]);
  // After a first try at joining: 'new' asks a newcomer to pick a combo, 'existing' asks a returning member for theirs.
  const [secretStep, setSecretStep] = useState<null | { kind: 'new' | 'existing'; name: string }>(null);

  async function run(fn: () => Promise<{ token: string; groupId: string } | null>) {
    setBusy(true);
    setError('');
    try {
      const done = await fn();
      if (done) await onSignedIn(done.token, done.groupId);
    } catch (err) {
      setError(err instanceof HttpError ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  const join = (e: Event) => {
    e.preventDefault();
    run(async () => {
      const r = await api<{ token?: string; groupId?: string; needSecret?: 'new' | 'existing'; username?: string }>('POST', '/api/join', {
        code,
        username,
        secret: secretStep && secret.length === 3 ? secret : undefined,
      });
      if (r.needSecret) {
        setSecretStep({ kind: r.needSecret, name: r.username ?? username.trim() });
        setSecret([]);
        return null;
      }
      return { token: r.token!, groupId: r.groupId! };
    });
  };
  const resetStep = () => {
    setSecretStep(null);
    setSecret([]);
    setError('');
  };
  const start = (e: Event) => {
    e.preventDefault();
    run(() => api('POST', '/api/groups', { groupName: clubName, username, emoji, secret }));
  };
  const redeem = (e: Event) => {
    e.preventDefault();
    run(async () => {
      const r = await api<{ token?: string; groupId?: string; isInvite?: boolean }>('POST', '/api/link/redeem', { code: linkCode });
      if (r.isInvite) {
        setCode(linkCode);
        setLinkCode('');
        setMode('join');
        toast('That’s your club’s invite code! Now type your name to log back in. 🎟️');
        return null;
      }
      return { token: r.token!, groupId: r.groupId! };
    });
  };

  return (
    <div class="welcome">
      <header class="hero">
        <Mascot size={150} mood={mode === 'start' ? 'party' : 'worried'} />
        <h1>
          Chonk <span>Club</span>
        </h1>
        <p class="tagline">Lose weight together. Roast each other lovingly.</p>
      </header>

      {sessions.length > 0 && (
        <section class="card stack">
          <h3>Your clubs</h3>
          {sessions.map((s) => (
            <button key={s.groupId} class="club-row" onClick={() => onOpen(s.groupId)}>
              <span class="club-emoji">{s.emoji}</span>
              <span class="grow">
                <strong>{s.groupName}</strong>
                <small class="muted-text">as {s.username}</small>
              </span>
              <span aria-hidden="true">→</span>
            </button>
          ))}
        </section>
      )}

      <section class="card">
        <div class="tabs" role="tablist">
          <button role="tab" aria-selected={mode === 'join'} class={mode === 'join' ? 'on' : ''} onClick={() => setMode('join')}>
            🎟️ Join a club
          </button>
          <button role="tab" aria-selected={mode === 'start'} class={mode === 'start' ? 'on' : ''} onClick={() => setMode('start')}>
            🏗️ Start one
          </button>
        </div>

        {mode === 'join' && (
          <form class="stack" onSubmit={join}>
            <label class="field">
              <span>Invite code</span>
              <input
                class="code-input"
                value={code}
                placeholder="ABCD-EFGH"
                autoComplete="off"
                autoCapitalize="characters"
                spellcheck={false}
                onInput={(e) => {
                  setCode(formatCodeInput((e.target as HTMLInputElement).value));
                  if (secretStep) resetStep();
                }}
                required
              />
            </label>
            <label class="field">
              <span>Your name in the club</span>
              <input
                value={username}
                placeholder="e.g. Snack Destroyer"
                maxLength={20}
                autoComplete="nickname"
                onInput={(e) => {
                  setUsername((e.target as HTMLInputElement).value);
                  if (secretStep) resetStep();
                }}
                required
              />
              <small class="muted-text">Already a member? Use the same name to log back in.</small>
            </label>
            {secretStep && (
              <div class="secret-box stack">
                {secretStep.kind === 'existing' ? (
                  <p class="center">
                    👋 Welcome back, <strong>{secretStep.name}</strong>! Tap your secret emoji combo.
                  </p>
                ) : (
                  <p class="center">
                    🔐 <strong>Pick a secret emoji combo.</strong> You'll tap it to log back in on any phone. Make it a tiny story, like 🐸🍕🚀.
                  </p>
                )}
                <SecretPicker value={secret} onChange={setSecret} />
              </div>
            )}
            {error && <p class="error-text">{error}</p>}
            <button class="btn big" disabled={busy || code.length < 9 || username.trim().length < 2 || (secretStep !== null && secret.length < 3)}>
              {busy ? 'Opening the doors…' : secretStep?.kind === 'existing' ? 'Log me back in 🔑' : 'Let me in 🐾'}
            </button>
          </form>
        )}

        {mode === 'start' && (
          <form class="stack" onSubmit={start}>
            <label class="field">
              <span>Club name</span>
              <input
                value={clubName}
                placeholder="e.g. The Shrinking Violets"
                maxLength={40}
                onInput={(e) => setClubName((e.target as HTMLInputElement).value)}
                required
              />
            </label>
            <div class="field">
              <span>Club mascot</span>
              <div class="emoji-picker">
                {EMOJIS.map((e) => (
                  <button type="button" key={e} class={e === emoji ? 'on' : ''} onClick={() => setEmoji(e)} aria-label={`Mascot ${e}`}>
                    {e}
                  </button>
                ))}
              </div>
            </div>
            <label class="field">
              <span>Your name</span>
              <input
                value={username}
                placeholder="e.g. Captain Carbs"
                maxLength={20}
                autoComplete="nickname"
                onInput={(e) => setUsername((e.target as HTMLInputElement).value)}
                required
              />
            </label>
            <div class="field">
              <span>Your secret emoji combo</span>
              <small class="muted-text">With the invite code and your name, it logs you back in on any phone. Make it a tiny story!</small>
              <SecretPicker value={secret} onChange={setSecret} />
            </div>
            {error && <p class="error-text">{error}</p>}
            <button class="btn big pink" disabled={busy || clubName.trim().length < 2 || username.trim().length < 2 || secret.length < 3}>
              {busy ? 'Building the clubhouse…' : 'Create my club 🎉'}
            </button>
          </form>
        )}

        {mode === 'link' && (
          <form class="stack" onSubmit={redeem}>
            <p class="muted-text">
              Got a one-time login code from your other phone, or a rescue code from an admin? Pop it in to continue as yourself. (To log back in with the club's invite code, use “Join a club” with the same name.)
            </p>
            <label class="field">
              <span>Login code</span>
              <input
                class="code-input"
                value={linkCode}
                placeholder="ABCD-EFGH"
                autoComplete="one-time-code"
                autoCapitalize="characters"
                spellcheck={false}
                onInput={(e) => setLinkCode(formatCodeInput((e.target as HTMLInputElement).value))}
                required
              />
            </label>
            {error && <p class="error-text">{error}</p>}
            <button class="btn big" disabled={busy || linkCode.length < 9}>
              {busy ? 'Checking…' : 'Log me in 🔑'}
            </button>
          </form>
        )}
      </section>

      <p class="center small">
        {mode === 'link' ? (
          <button class="link-btn" onClick={() => setMode('join')}>
            ← Back to joining
          </button>
        ) : (
          <button
            class="link-btn"
            onClick={() => {
              setMode('link');
              setError('');
            }}
          >
            Got a login code or a rescue code?
          </button>
        )}
      </p>

      <footer class="foot">
        No emails. No passwords. Just vibes and an invite code.
        <br />
        <button class="link-btn" onClick={() => toast('Join with the invite code and a name. To log back in on any phone, use the same code, the same name and your secret emoji combo. 🔐')}>
          How does sign-in work?
        </button>
      </footer>
    </div>
  );
}
