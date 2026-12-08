import { useEffect, useState } from 'preact/hooks';
import { HttpError, type ClubState, type Member, type Unit } from '../api';
import { Avatar } from '../components/Avatar';
import { SecretPicker } from '../components/SecretPicker';
import { Confirm, Sheet, Spinner, toast, Toggle } from '../components/ui';
import { copyText, fmtDate, fmtDelta, fmtNum, fmtPct, fmtWeight, sharedWeights, timeAgo, toUnit } from '../util';

type Call = <T = Record<string, unknown>>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown) => Promise<T>;

interface Props {
  state: ClubState;
  call: Call;
  drawing: boolean;
  onDraw: (vibe: string) => Promise<void>;
  refresh: () => Promise<void>;
  onLogout: () => Promise<void>;
  onLeft: () => void;
}

const VIBES = [
  'a sleepy cat who loves pizza',
  'a gym frog with tiny dumbbells',
  'a donut trying its very best',
  'a determined hamster on a treadmill',
  'a broccoli superhero',
  'a penguin doing yoga',
];

const OVEN = [
  'Sharpening the crayons…',
  'Sketching the silhouette…',
  'Teaching the AI to draw cheeks…',
  'Adding a healthy amount of chonk…',
  'Consulting the council of cats…',
  'Mixing pastel paint…',
  'Shading the tummy…',
  'Almost there, adding sparkle…',
];

const CLUB_EMOJIS = ['🐱', '🦊', '🦛', '🐻', '🐧', '🐨', '🍩', '🥦', '🔥', '🐢', '🦄', '💪', '🍕', '🏋️', '🌟', '🌈'];

function errMsg(err: unknown) {
  return err instanceof HttpError ? err.message : 'Something went wrong.';
}

export function Club({ state, call, drawing, onDraw, refresh, onLogout, onLeft }: Props) {
  const me = state.members.find((m) => m.id === state.me.id)!;
  const inviteLink = `${location.origin}/join/${state.group.inviteCode}`;
  const shareText = `Join my weight-loss club “${state.group.name}” on Chonk Club ${state.group.emoji}\nCode: ${state.group.inviteCode}\n${inviteLink}`;

  const [confirm, setConfirm] = useState<null | 'leave' | 'logout' | 'rotate'>(null);
  const [pickingSecret, setPickingSecret] = useState(false);
  const [linkCode, setLinkCode] = useState<{ code: string; expiresAt: string; forName?: string } | null>(null);
  const [managing, setManaging] = useState<Member | null>(null);

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Chonk Club', text: shareText });
        return;
      } catch {
        /* cancelled */
      }
    }
    if (await copyText(shareText)) toast('Invite copied! Paste it in your old WhatsApp group. 😏');
  }

  async function makeLinkCode() {
    try {
      setLinkCode(await call<{ code: string; expiresAt: string }>('POST', '/api/me/link'));
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  }

  return (
    <div class="stack-lg">
      <section class="card invite stack">
        <div class="row between">
          <h3>
            {state.group.emoji} {state.group.name}
          </h3>
          <span class="pill">
            {state.members.length} {state.members.length === 1 ? 'member' : 'members'}
          </span>
        </div>
        <p class="muted-text small">Only people with this code can join. Share it with your crew.</p>
        <button
          class="invite-code"
          onClick={async () => (await copyText(state.group.inviteCode)) && toast('Code copied! 📋')}
          aria-label="Copy invite code"
        >
          {state.group.inviteCode}
        </button>
        <div class="two-btns">
          <button class="btn" onClick={share}>
            📤 Share invite
          </button>
          <a class="btn green" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noopener noreferrer">
            💬 WhatsApp
          </a>
        </div>
        {state.me.isAdmin && (
          <button class="link-btn small" onClick={() => setConfirm('rotate')}>
            🔄 Make a new code (old one stops working)
          </button>
        )}
      </section>

      <Profile state={state} me={me} call={call} refresh={refresh} />

      <AvatarStudio me={me} call={call} refresh={refresh} drawing={drawing} onDraw={onDraw} />

      <section class="card stack">
        <h3>Members</h3>
        <ul class="member-list">
          {state.members.map((m) => (
            <li key={m.id}>
              <button class="member-row" onClick={() => setManaging(m)} aria-label={`${m.username}'s profile`}>
                <Avatar member={m} size={40} />
                <div class="grow">
                  <strong>
                    {m.username} {m.isAdmin && <span title="Admin">👑</span>}
                    {m.id === me.id && <span class="muted-text"> (you)</span>}
                  </strong>
                  <small class="muted-text">
                    joined {timeAgo(m.joinedAt)} · {m.stats.logs} weigh-ins
                  </small>
                  {sharedWeights(m, state.me.unit) && <small class="weights-line">⚖️ {sharedWeights(m, state.me.unit)}</small>}
                </div>
                <span class="chev" aria-hidden="true">
                  ›
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {state.me.isAdmin && <AdminSettings state={state} call={call} refresh={refresh} />}

      <section class="card stack" id="signin">
        <h3>Signing in</h3>
        <p class="muted-text small">
          To log in on any phone, enter the invite code and your name <strong>{state.me.username}</strong>
          {state.me.hasSecret ? ', then tap your secret emoji combo.' : '.'}
        </p>
        {state.me.hasSecret ? (
          <p class="small">🔐 Your secret combo is set.</p>
        ) : (
          <p class="small error-text">⚠️ No secret combo yet, so anyone with the invite code could log in as you.</p>
        )}
        <button class={state.me.hasSecret ? 'btn ghost' : 'btn'} onClick={() => setPickingSecret(true)}>
          🔐 {state.me.hasSecret ? 'Change my secret combo' : 'Set my secret combo'}
        </button>
        <button class="btn ghost" onClick={makeLinkCode}>
          📱 Log in on another device
        </button>
        <div class="row gap wrap">
          <button class="btn ghost grow" onClick={() => setConfirm('logout')}>
            👋 Log out
          </button>
          <button class="btn ghost grow danger-text" onClick={() => setConfirm('leave')}>
            🚪 Leave club
          </button>
        </div>
      </section>

      <SecretSheet open={pickingSecret} call={call} refresh={refresh} onClose={() => setPickingSecret(false)} />

      <Sheet open={linkCode !== null} onClose={() => setLinkCode(null)} title={linkCode?.forName ? `Rescue code for ${linkCode.forName}` : 'Your login code'}>
        {linkCode && (
          <div class="stack center">
            <p class="muted-text">
              {linkCode.forName
                ? `Send this to ${linkCode.forName}. On the welcome screen they tap “Use a login code”. Works once, for 24 hours.`
                : 'On your other device, open this site and tap “Use a login code”. Works once, for 15 minutes.'}
            </p>
            <button class="invite-code" onClick={async () => (await copyText(linkCode.code)) && toast('Copied! 📋')}>
              {linkCode.code}
            </button>
            <button
              class="btn"
              onClick={async () => (await copyText(`${location.origin}/link/${linkCode.code}`)) && toast('Login link copied! Keep it secret. 🤫')}
            >
              🔗 Copy as a link
            </button>
            <p class="small muted-text">Anyone with this code can sign in as {linkCode.forName ?? 'you'}, so keep it private.</p>
          </div>
        )}
      </Sheet>

      <MemberSheet
        member={managing}
        unit={state.me.unit}
        canManage={state.me.isAdmin && managing?.id !== me.id}
        call={call}
        refresh={refresh}
        onClose={() => setManaging(null)}
        onRescue={(code, expiresAt, forName) => {
          setManaging(null);
          setLinkCode({ code, expiresAt, forName });
        }}
      />

      <Confirm
        open={confirm === 'logout'}
        title="Log out on this device?"
        message={
          <>
            To get back in, enter the invite code and the name <strong>{me.username}</strong>
            {state.me.hasSecret ? ', then your secret emoji combo' : ''}. (Your data stays safe.)
          </>
        }
        confirmLabel="Log out"
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          setConfirm(null);
          await onLogout();
        }}
      />
      <Confirm
        open={confirm === 'leave'}
        title="Leave the club?"
        message="This deletes your weigh-ins, posts and reactions in this club. No take-backs! 😢"
        confirmLabel="Leave forever"
        danger
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          try {
            await call('DELETE', '/api/me');
            setConfirm(null);
            onLeft();
          } catch (err) {
            toast(errMsg(err), 'error');
          }
        }}
      />
      <Confirm
        open={confirm === 'rotate'}
        title="Make a new invite code?"
        message="The current code will stop working. Members already in the club are not affected."
        confirmLabel="New code 🔄"
        onClose={() => setConfirm(null)}
        onConfirm={async () => {
          try {
            await call('POST', '/api/admin/invite/rotate');
            await refresh();
            toast('Fresh code minted! 🪙');
          } catch (err) {
            toast(errMsg(err), 'error');
          }
          setConfirm(null);
        }}
      />
    </div>
  );
}

/** What everyone may see about a member: percentages always, weights only if they share them. */
function MemberStats({ member, unit }: { member: Member; unit: Unit }) {
  const s = member.stats;
  const lost = s.lostPct === null ? '—' : s.lostPct >= 0 ? `−${fmtPct(s.lostPct)}` : `+${fmtPct(-s.lostPct)}`;
  const shared = member.sharesWeights && s.currentKg !== null && s.currentKg !== undefined;
  return (
    <div class="stack">
      <div class="mini-stats">
        <div>
          <span>Since start</span>
          <strong>{lost}</strong>
        </div>
        <div>
          <span>This week</span>
          <strong>{fmtPct(s.weekChangePct, true)}</strong>
        </div>
        <div>
          <span>Streak</span>
          <strong>
            {s.streak} {s.streak >= 3 ? '🔥' : 'd'}
          </strong>
        </div>
        <div>
          <span>Goal</span>
          <strong>{s.goalProgress === null ? '—' : `${Math.round(s.goalProgress * 100)}%`}</strong>
        </div>
      </div>
      {shared ? (
        <div class="mini-stats weights">
          <div>
            <span>Start</span>
            <strong>{fmtWeight(s.startKg, unit)}</strong>
          </div>
          <div>
            <span>Now</span>
            <strong>{fmtWeight(s.currentKg, unit)}</strong>
          </div>
          <div>
            <span>Lost</span>
            <strong>{s.lostKg === null || s.lostKg === undefined ? '—' : fmtDelta(-s.lostKg, unit)}</strong>
          </div>
          <div>
            <span>Goal</span>
            <strong>{fmtWeight(s.goalKg, unit)}</strong>
          </div>
        </div>
      ) : (
        <p class="small muted-text center">🤫 {member.username} keeps their actual weights private.</p>
      )}
    </div>
  );
}

function SecretSheet({ open, call, refresh, onClose }: { open: boolean; call: Call; refresh: () => Promise<void>; onClose: () => void }) {
  const [secret, setSecret] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => setSecret([]), [open]);

  async function save() {
    setBusy(true);
    try {
      await call('PATCH', '/api/me', { secret });
      await refresh();
      onClose();
      toast(`Secret combo saved: ${secret.join('')}. Don't forget it! 🔐`, 'party');
    } catch (err) {
      toast(errMsg(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Your secret combo">
      <div class="stack">
        <p class="muted-text center">
          Pick three emojis in order. With the invite code and your name, they log you back in on any phone. Make it a tiny story, like
          🐸🍕🚀.
        </p>
        <SecretPicker value={secret} onChange={setSecret} />
        <button class="btn big" disabled={busy || secret.length < 3} onClick={save}>
          {busy ? 'Saving…' : 'Save my combo'}
        </button>
      </div>
    </Sheet>
  );
}

function Profile({ state, me, call, refresh }: { state: ClubState; me: Member; call: Call; refresh: () => Promise<void> }) {
  const [unit, setUnit] = useState<Unit>(state.me.unit);
  const [username, setUsername] = useState(state.me.username);
  const conv = (kg: number | null, u: Unit) => (kg === null ? '' : fmtNum(toUnit(kg, u), 1).replace(/,/g, ''));
  const [start, setStart] = useState(conv(state.me.startKg, state.me.unit));
  const [goal, setGoal] = useState(conv(state.me.goalKg, state.me.unit));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setStart(conv(state.me.startKg, unit));
    setGoal(conv(state.me.goalKg, unit));
  }, [unit, state.me.startKg, state.me.goalKg]);

  async function save(e: Event) {
    e.preventDefault();
    setBusy(true);
    try {
      await call('PATCH', '/api/me', {
        username,
        unit,
        startWeight: start.trim() === '' ? null : Number(start.replace(',', '.')),
        goalWeight: goal.trim() === '' ? null : Number(goal.replace(',', '.')),
      });
      await refresh();
      toast('Profile saved! Looking good. 😎');
    } catch (err) {
      toast(errMsg(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  async function setShare(v: boolean) {
    try {
      await call('PATCH', '/api/me', { shareWeights: v });
      await refresh();
      toast(v ? 'Your weights are now visible to the club. Brave! 🦁' : 'Weights hidden. Mystery mode on. 🕶️');
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  }

  return (
    <form class="card stack" onSubmit={save}>
      <h3>Your profile</h3>
      <label class="field">
        <span>Name</span>
        <input value={username} maxLength={20} onInput={(e) => setUsername((e.target as HTMLInputElement).value)} />
      </label>
      <div class="field">
        <span>Units</span>
        <div class="seg">
          {(['kg', 'lb'] as const).map((u) => (
            <button type="button" key={u} class={unit === u ? 'on' : ''} onClick={() => setUnit(u)}>
              {u}
            </button>
          ))}
        </div>
      </div>
      <div class="row gap">
        <label class="field grow">
          <span>Start weight ({unit})</span>
          <input
            inputMode="decimal"
            value={start}
            placeholder={me.stats.logs ? 'first weigh-in' : 'optional'}
            onInput={(e) => setStart((e.target as HTMLInputElement).value)}
          />
        </label>
        <label class="field grow">
          <span>Goal ({unit})</span>
          <input inputMode="decimal" value={goal} placeholder="optional" onInput={(e) => setGoal((e.target as HTMLInputElement).value)} />
        </label>
      </div>
      <button class="btn" disabled={busy}>
        {busy ? 'Saving…' : 'Save profile'}
      </button>
      <Toggle
        checked={state.me.shareWeights}
        onChange={setShare}
        label="Show my actual weights to the club"
        hint="Off: others only see percentages. On: they see kilos/pounds too."
      />
    </form>
  );
}

function AvatarStudio({
  me,
  call,
  refresh,
  drawing,
  onDraw,
}: {
  me: Member;
  call: Call;
  refresh: () => Promise<void>;
  drawing: boolean;
  onDraw: (vibe: string) => Promise<void>;
}) {
  const [vibe, setVibe] = useState('');
  const [starting, setStarting] = useState(false);
  const busy = drawing || starting;
  const [line, setLine] = useState(0);

  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setLine((l) => Math.min(l + 1, OVEN.length - 1)), 9000);
    return () => clearInterval(t);
  }, [busy]);

  async function generate() {
    setStarting(true);
    setLine(0);
    await onDraw(vibe);
    setStarting(false);
  }

  async function shuffle() {
    try {
      await call('POST', '/api/me/avatar/shuffle');
      await refresh();
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  }

  return (
    <section class="card stack">
      <h3>Avatar studio</h3>
      <div class="avatar-studio">
        <Avatar member={me} size={104} />
        <div class="grow stack-sm">
          <button class="btn ghost" onClick={shuffle} disabled={busy}>
            🎲 Random blob
          </button>
          <p class="small muted-text">Or let our AI artist draw you (a few per day):</p>
        </div>
      </div>
      {busy ? (
        <div class="stack-sm center">
          <Spinner label={OVEN[line]} />
          <p class="small muted-text">
            Our artist takes its time: usually 30–90 seconds. Feel free to wander off, it keeps drawing in the background and we’ll
            let you know. 🎨
          </p>
        </div>
      ) : (
        <>
          <input
            value={vibe}
            maxLength={160}
            placeholder="Describe your vibe, e.g. a gym frog"
            onInput={(e) => setVibe((e.target as HTMLInputElement).value)}
          />
          <div class="chips">
            {VIBES.map((v) => (
              <button key={v} type="button" class="chip" onClick={() => setVibe(v)}>
                {v}
              </button>
            ))}
          </div>
          <button class="btn pink" onClick={generate}>
            ✨ Draw me (AI)
          </button>
        </>
      )}
    </section>
  );
}

function AdminSettings({ state, call, refresh }: { state: ClubState; call: Call; refresh: () => Promise<void> }) {
  const [name, setName] = useState(state.group.name);
  const [emoji, setEmoji] = useState(state.group.emoji);
  const [busy, setBusy] = useState(false);

  async function save(e: Event) {
    e.preventDefault();
    setBusy(true);
    try {
      await call('PATCH', '/api/admin/group', { name, emoji });
      await refresh();
      toast('Club updated! 🏠');
    } catch (err) {
      toast(errMsg(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form class="card stack" onSubmit={save}>
      <h3>👑 Admin corner</h3>
      <label class="field">
        <span>Club name</span>
        <input value={name} maxLength={40} onInput={(e) => setName((e.target as HTMLInputElement).value)} />
      </label>
      <div class="field">
        <span>Club mascot</span>
        <div class="emoji-picker">
          {CLUB_EMOJIS.map((e) => (
            <button type="button" key={e} class={e === emoji ? 'on' : ''} onClick={() => setEmoji(e)}>
              {e}
            </button>
          ))}
        </div>
      </div>
      <button class="btn" disabled={busy}>
        Save club
      </button>
      <p class="small muted-text">Tap ⋯ next to a member to make them admin, give them a rescue code, or remove them.</p>
    </form>
  );
}

function MemberSheet({
  member,
  unit,
  canManage,
  call,
  refresh,
  onClose,
  onRescue,
}: {
  member: Member | null;
  unit: Unit;
  canManage: boolean;
  call: Call;
  refresh: () => Promise<void>;
  onClose: () => void;
  onRescue: (code: string, expiresAt: string, forName: string) => void;
}) {
  const [confirmRemove, setConfirmRemove] = useState(false);
  if (!member) return null;

  async function act(fn: () => Promise<void>) {
    try {
      await fn();
    } catch (err) {
      toast(errMsg(err), 'error');
    }
  }

  return (
    <>
      <Sheet open={!confirmRemove} onClose={onClose} title={member.username}>
        <div class="stack">
          <div class="row gap">
            <Avatar member={member} size={56} />
            <p class="muted-text small">
              Joined {timeAgo(member.joinedAt)} · last seen {timeAgo(member.lastSeenAt)}
              {member.stats.lastLoggedOn && <> · last weigh-in {fmtDate(member.stats.lastLoggedOn)}</>}
            </p>
          </div>
          <MemberStats member={member} unit={unit} />
          {canManage && (
            <>
          <button
            class="btn ghost"
            onClick={() =>
              act(async () => {
                const r = await call<{ code: string; expiresAt: string }>('POST', `/api/admin/members/${member.id}/rescue`);
                onRescue(r.code, r.expiresAt, member.username);
              })
            }
          >
            🛟 Make a rescue code (lost phone)
          </button>
          <button
            class="btn ghost"
            onClick={() =>
              act(async () => {
                await call('POST', `/api/admin/members/${member.id}/admin`, { isAdmin: !member.isAdmin });
                await refresh();
                onClose();
                toast(member.isAdmin ? `${member.username} is no longer an admin.` : `${member.username} is now an admin! 👑`);
              })
            }
          >
            {member.isAdmin ? '🙅 Remove admin' : '👑 Make admin'}
          </button>
          <button class="btn ghost danger-text" onClick={() => setConfirmRemove(true)}>
            🚫 Remove from club
          </button>
            </>
          )}
        </div>
      </Sheet>
      <Confirm
        open={confirmRemove}
        title={`Remove ${member.username}?`}
        message="Their weigh-ins and posts in this club are deleted. They can rejoin with the invite code unless you make a new one."
        confirmLabel="Remove"
        danger
        onClose={() => {
          setConfirmRemove(false);
          onClose();
        }}
        onConfirm={() =>
          act(async () => {
            await call('DELETE', `/api/admin/members/${member.id}`);
            await refresh();
            setConfirmRemove(false);
            onClose();
            toast(`${member.username} has left the building. 🚪`);
          })
        }
      />
    </>
  );
}
