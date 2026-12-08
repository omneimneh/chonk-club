import { useState } from 'preact/hooks';
import type { ClubState, Member, Post } from '../api';
import { Avatar, svgDataUrl } from '../components/Avatar';
import { Confirm } from '../components/ui';
import { fmtDelta, fmtPct, fmtWeight, timeAgo } from '../util';

const REACTIONS = ['🔥', '💪', '😂', '🍩', '👏', '😱'];
const PROMPTS = ['Confess a snack 🍪', 'Share a win 🏆', 'Roast someone (lovingly) 🔥', 'Post a workout 🏋️', 'Ask for motivation 🙏'];

interface Props {
  state: ClubState;
  posts: Post[];
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  onPost: (body: string) => Promise<boolean>;
  onReact: (postId: string, emoji: string) => void;
  onDelete: (postId: string) => Promise<void>;
}

export function Feed({ state, posts, hasMore, loadingMore, onLoadMore, onPost, onReact, onDelete }: Props) {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const members = new Map(state.members.map((m) => [m.id, m]));

  async function send(e: Event) {
    e.preventDefault();
    if (!draft.trim()) return;
    setSending(true);
    if (await onPost(draft)) setDraft('');
    setSending(false);
  }

  return (
    <div class="stack-lg">
      <form class="card composer" onSubmit={send}>
        <textarea
          value={draft}
          maxLength={500}
          rows={draft.length > 60 ? 3 : 2}
          placeholder={`Say something to ${state.group.name}…`}
          onInput={(e) => setDraft((e.target as HTMLTextAreaElement).value)}
        />
        <div class="row between wrap gap-sm">
          <div class="chips">
            {!draft &&
              PROMPTS.slice(0, 3).map((p) => (
                <button type="button" key={p} class="chip" onClick={() => setDraft(`${p.split(' ').slice(-1)[0]} `)}>
                  {p}
                </button>
              ))}
          </div>
          <button class="btn" disabled={sending || !draft.trim()}>
            {sending ? 'Sending…' : 'Post 📣'}
          </button>
        </div>
      </form>

      {posts.length === 0 && <p class="center muted-text">It’s quiet in here… too quiet. Say hi! 👋</p>}

      {posts.map((p) => (
        <PostCard
          key={p.id}
          post={p}
          author={p.memberId ? members.get(p.memberId) : undefined}
          state={state}
          onReact={onReact}
          onDelete={() => setDeleting(p.id)}
        />
      ))}

      {hasMore && (
        <button class="btn ghost" disabled={loadingMore} onClick={onLoadMore}>
          {loadingMore ? 'Digging through the archives…' : 'Load older posts'}
        </button>
      )}

      <Confirm
        open={deleting !== null}
        title="Delete this post?"
        message="It will vanish like a donut at a team meeting."
        confirmLabel="Delete 🗑️"
        danger
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await onDelete(deleting);
          setDeleting(null);
        }}
      />
    </div>
  );
}

function PostCard({
  post,
  author,
  state,
  onReact,
  onDelete,
}: {
  post: Post;
  author?: Member;
  state: ClubState;
  onReact: (postId: string, emoji: string) => void;
  onDelete: () => void;
}) {
  const unit = state.me.unit;
  const name = author?.username ?? 'A former member';
  const mine = post.memberId === state.me.id;
  const canDelete = (mine && post.kind === 'text') || state.me.isAdmin;
  const m = post.meta;

  let content;
  let tone = '';
  switch (post.kind) {
    case 'join':
      tone = 'tone-join';
      content = (
        <p class="event-line">
          {m.founder ? '🏗️' : '🐣'} <strong>{name}</strong> {m.founder ? 'started the club! Let the shrinkening begin.' : 'joined the club! Welcome to the chonk side.'}
        </p>
      );
      break;
    case 'milestone':
      tone = 'tone-party';
      content = m.goal ? (
        <div class="milestone">
          <span class="big-emoji bounce">🎯</span>
          <p>
            <strong>{name}</strong> REACHED THEIR GOAL!!!
          </p>
          <p class="small">Somebody get this legend a (small) cake. 🎂</p>
        </div>
      ) : (
        <div class="milestone">
          <span class="big-emoji bounce">🏅</span>
          <p>
            <strong>{name}</strong> just hit <strong>{m.pct}% lost</strong>!
          </p>
          <p class="small">Milestone unlocked. The scale is filing a complaint.</p>
        </div>
      );
      break;
    case 'avatar':
      tone = 'tone-join';
      content = (
        <div class="avatar-post">
          {author?.avatarSvg && <img src={svgDataUrl(author.avatarSvg)} alt={`${name}'s new avatar`} />}
          <p class="event-line">
            🎨 <strong>{name}</strong> got a fresh new look{m.vibe ? <>: “{m.vibe}”</> : '!'}
          </p>
        </div>
      );
      break;
    case 'weighin': {
      const down = typeof m.deltaPct === 'number' && m.deltaPct < 0;
      const up = typeof m.deltaPct === 'number' && m.deltaPct > 0;
      tone = down ? 'tone-down' : up ? 'tone-up' : '';
      const change = m.first
        ? '⚖️ First weigh-in! Baseline locked.'
        : typeof m.deltaKg === 'number'
          ? `${down ? '📉' : up ? '📈' : '⚖️'} ${fmtDelta(m.deltaKg, unit)}`
          : `${down ? '📉' : up ? '📈' : '⚖️'} ${fmtPct(m.deltaPct, true)}`;
      content = (
        <div class="weighin">
          <p class="weighin-change">
            {change}
            {typeof m.weightKg === 'number' && <span class="muted-text small"> · now {fmtWeight(m.weightKg, unit)}</span>}
          </p>
          {typeof m.lostPct === 'number' && !m.first && (
            <p class="small">
              Total since start: <strong>{m.lostPct >= 0 ? `−${fmtPct(m.lostPct)}` : `+${fmtPct(-m.lostPct)}`}</strong>
              {m.backdated && <span class="muted-text"> · logged for {m.date}</span>}
            </p>
          )}
          {m.quip && <p class="quip">🐱 {m.quip}</p>}
          {post.body && <p class="post-body">{post.body}</p>}
        </div>
      );
      break;
    }
    default:
      content = <p class="post-body">{post.body}</p>;
  }

  return (
    <article class={`card post ${tone}`}>
      <header class="post-head">
        <Avatar member={author} size={38} />
        <div class="grow">
          <strong>{name}</strong>
          {author?.isAdmin && <span class="badge">👑</span>}
          <small class="muted-text"> · {timeAgo(post.createdAt)}</small>
        </div>
        {canDelete && (
          <button class="icon-btn small" aria-label="Delete post" onClick={onDelete}>
            ⋯
          </button>
        )}
      </header>
      {content}
      <footer class="reactions">
        {REACTIONS.map((e) => {
          const who = post.reactions[e] ?? [];
          const on = who.includes(state.me.id);
          return (
            <button
              key={e}
              class={`react ${on ? 'on' : ''} ${who.length ? 'has' : ''}`}
              onClick={() => onReact(post.id, e)}
              aria-pressed={on}
              title={who.map((id) => state.members.find((x) => x.id === id)?.username ?? '?').join(', ')}
            >
              {e}
              {who.length > 0 && <span>{who.length}</span>}
            </button>
          );
        })}
      </footer>
    </article>
  );
}
