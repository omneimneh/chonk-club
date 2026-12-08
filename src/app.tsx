import { Component, type ComponentChildren } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import {
  api,
  HttpError,
  loadCurrent,
  loadSessions,
  localToday,
  saveCurrent,
  saveSessions,
  type ClubState,
  type Post,
  type Session,
} from './api';
import { Avatar } from './components/Avatar';
import { confetti, Sheet, Spinner, toast, Toaster } from './components/ui';
import { Board } from './screens/Board';
import { Club } from './screens/Club';
import { Feed } from './screens/Feed';
import { Home } from './screens/Home';
import { Welcome } from './screens/Welcome';
import { WeighInSheet } from './screens/WeighIn';

type Tab = 'home' | 'feed' | 'board' | 'club';
const TABS: Tab[] = ['home', 'feed', 'board', 'club'];

const parseTab = (): Tab => {
  const t = location.hash.slice(1) as Tab;
  return TABS.includes(t) ? t : 'home';
};

/** /join/CODE and /link/CODE deep links, read once on load. */
function readDeepLink(): { code?: string; link?: string } | null {
  const m = location.pathname.match(/^\/(join|link)\/([A-Za-z0-9-]{4,12})\/?$/);
  if (!m) return null;
  history.replaceState(null, '', '/');
  return m[1] === 'join' ? { code: m[2] } : { link: m[2] };
}

const msg = (err: unknown) => (err instanceof HttpError ? err.message : 'Something went wrong.');

export function App() {
  return (
    <>
      <Boundary>
        <Shell />
      </Boundary>
      <Toaster />
    </>
  );
}

/** Shows a way out instead of a blank page if a screen crashes. */
class Boundary extends Component<{ children: ComponentChildren }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('render crash:', error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div class="welcome">
        <section class="card stack center">
          <h3>😿 Oops, the app tripped over a donut</h3>
          <p class="small muted-text">{this.state.error.message || String(this.state.error)}</p>
          <button class="btn big" onClick={() => location.reload()}>
            🔄 Reload
          </button>
        </section>
      </div>
    );
  }
}

function Shell() {
  const [sessions, setSessions] = useState<Session[]>(loadSessions);
  const [currentId, setCurrentId] = useState<string | null>(() => {
    const list = loadSessions();
    const c = loadCurrent();
    return list.find((s) => s.groupId === c)?.groupId ?? list[0]?.groupId ?? null;
  });
  const [welcome, setWelcome] = useState<{ code?: string; link?: string } | null>(readDeepLink);
  const [tab, setTab] = useState<Tab>(parseTab);
  const [state, setState] = useState<ClubState | null>(null);
  const [loadError, setLoadError] = useState('');
  const [posts, setPosts] = useState<Post[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [weighing, setWeighing] = useState(false);
  const [switcher, setSwitcher] = useState(false);
  const [seenAt, setSeenAt] = useState('');
  const [drawing, setDrawing] = useState(false);
  const drawTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const session = sessions.find((s) => s.groupId === currentId) ?? null;
  const token = session?.token;
  const postsRef = useRef<Post[]>([]);
  const preloaded = useRef<ClubState | null>(null);
  postsRef.current = posts;
  const stateRef = useRef<ClubState | null>(null);
  stateRef.current = state;

  const updateSessions = (list: Session[]) => {
    setSessions(list);
    saveSessions(list);
  };

  const go = (t: Tab) => {
    location.hash = t;
    setTab(t);
    window.scrollTo({ top: 0 });
  };

  useEffect(() => {
    const onHash = () => setTab(parseTab());
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);

  const dropSession = useCallback(
    (groupId: string) => {
      const list = loadSessions().filter((s) => s.groupId !== groupId);
      updateSessions(list);
      const next = list[0]?.groupId ?? null;
      setCurrentId(next);
      saveCurrent(next);
      setState(null);
      setPosts([]);
    },
    [setSessions],
  );

  const call = useCallback(
    async <T,>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, body?: unknown): Promise<T> => {
      if (!session) throw new HttpError(401, 'Not signed in.');
      try {
        return await api<T>(method, path, body, session.token);
      } catch (err) {
        if (err instanceof HttpError && err.status === 401) {
          toast(`You are signed out of ${session.groupName}.`, 'error');
          dropSession(session.groupId);
        }
        throw err;
      }
    },
    [session, dropSession],
  );

  const loadState = useCallback(async () => {
    if (!session) return;
    try {
      const st = await call<ClubState>('GET', `/api/state?today=${localToday()}`);
      setState(st);
      setLoadError('');
      if (st.group.name !== session.groupName || st.group.emoji !== session.emoji || st.me.username !== session.username) {
        updateSessions(
          loadSessions().map((s) =>
            s.groupId === session.groupId ? { ...s, groupName: st.group.name, emoji: st.group.emoji, username: st.me.username } : s,
          ),
        );
      }
    } catch (err) {
      if (!(err instanceof HttpError && err.status === 401)) setLoadError(msg(err));
    }
  }, [session, call]);

  const loadFeed = useCallback(async () => {
    if (!session) return;
    try {
      const r = await call<{ posts: Post[]; hasMore: boolean }>('GET', '/api/feed');
      const fresh = r.posts;
      const oldest = fresh[fresh.length - 1]?.createdAt;
      const older = oldest ? postsRef.current.filter((p) => p.createdAt < oldest) : [];
      setPosts([...fresh, ...older]);
      if (!older.length) setHasMore(r.hasMore);
      // A post from someone we don't know yet means a new member joined: refresh the club.
      const known = stateRef.current?.members;
      if (known && fresh.some((p) => p.memberId && !known.some((m) => m.id === p.memberId))) loadState();
    } catch {
      /* the next poll will try again */
    }
  }, [session, call, loadState]);

  const stopDrawPoll = () => {
    if (drawTimer.current) clearTimeout(drawTimer.current);
    drawTimer.current = null;
  };

  /** Follows a background avatar drawing until it is done or failed. */
  const pollDrawing = useCallback(() => {
    stopDrawPoll();
    setDrawing(true);
    const tick = async () => {
      try {
        const job = await call<{ status: string; error: string | null }>('GET', '/api/me/avatar');
        if (job.status === 'drawing') {
          drawTimer.current = setTimeout(tick, 4000);
          return;
        }
        setDrawing(false);
        if (job.status === 'done') {
          await Promise.all([loadState(), loadFeed()]);
          confetti();
          toast('Behold, your new face! 🎨', 'party');
        } else if (job.status === 'failed') {
          toast(job.error ?? 'The avatar did not work out. Try again!', 'error');
        }
      } catch {
        drawTimer.current = setTimeout(tick, 8000);
      }
    };
    drawTimer.current = setTimeout(tick, 4000);
  }, [call, loadState, loadFeed]);

  async function drawAvatar(vibe: string) {
    try {
      await call('POST', '/api/me/avatar', { vibe });
      pollDrawing();
    } catch (err) {
      toast(msg(err), 'error');
    }
  }

  async function loadMore() {
    const last = posts[posts.length - 1];
    if (!last) return;
    setLoadingMore(true);
    try {
      const r = await call<{ posts: Post[]; hasMore: boolean }>('GET', `/api/feed?before=${encodeURIComponent(last.createdAt)}`);
      setPosts([...posts, ...r.posts.filter((p) => !posts.some((x) => x.id === p.id))]);
      setHasMore(r.hasMore);
    } catch (err) {
      toast(msg(err), 'error');
    } finally {
      setLoadingMore(false);
    }
  }

  // Load a club when it becomes current, then keep it fresh while the page is visible.
  useEffect(() => {
    if (!token) return;
    const pre = preloaded.current;
    preloaded.current = null;
    const fresh = pre && pre.group.id === currentId ? pre : null;
    setState(fresh);
    setPosts([]);
    setLoadError('');
    setSeenAt(localStorage.getItem(`chonk.seen.${currentId}`) ?? '');
    if (!fresh) loadState();
    loadFeed();
    stopDrawPoll();
    setDrawing(false);
    call<{ status: string }>('GET', '/api/me/avatar')
      .then((job) => job.status === 'drawing' && pollDrawing())
      .catch(() => {});
    const feedTimer = setInterval(() => document.visibilityState === 'visible' && loadFeed(), 20_000);
    const stateTimer = setInterval(() => document.visibilityState === 'visible' && loadState(), 90_000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        loadState();
        loadFeed();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(feedTimer);
      clearInterval(stateTimer);
      stopDrawPoll();
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [token]);

  // Mark the feed as read while looking at it.
  useEffect(() => {
    if (tab === 'feed' && posts[0] && currentId) {
      setSeenAt(posts[0].createdAt);
      localStorage.setItem(`chonk.seen.${currentId}`, posts[0].createdAt);
    }
  }, [tab, posts, currentId]);

  async function onSignedIn(newToken: string, groupId: string) {
    const st = await api<ClubState>('GET', `/api/state?today=${localToday()}`, undefined, newToken);
    const entry: Session = { token: newToken, groupId, groupName: st.group.name, emoji: st.group.emoji, username: st.me.username };
    updateSessions([...loadSessions().filter((s) => s.groupId !== groupId), entry]);
    preloaded.current = st;
    setCurrentId(groupId);
    saveCurrent(groupId);
    setWelcome(null);
    if (st.members.length === 1) {
      go('club');
      confetti();
      toast('Club created! Share the invite code with your crew. 🎉', 'party');
    } else {
      go('home');
      toast(`Welcome to ${st.group.name}, ${st.me.username}! ${st.group.emoji}`, 'party');
    }
  }

  function openClub(groupId: string) {
    setCurrentId(groupId);
    saveCurrent(groupId);
    setWelcome(null);
    setSwitcher(false);
    go('home');
  }

  async function saveWeighIn(weight: number, date: string, note: string): Promise<boolean> {
    if (!state) return false;
    try {
      const r = await call<{ quip: string; deltaKg: number | null; milestone: number | null; goalReached: boolean }>('POST', '/api/weighins', {
        weight,
        unit: state.me.unit,
        date,
        note,
        today: localToday(),
      });
      await Promise.all([loadState(), loadFeed()]);
      if (r.goalReached) {
        confetti(150);
        toast('🎯 GOAL REACHED! You absolute legend!', 'party');
      } else if (r.milestone) {
        confetti(120);
        toast(`🏅 ${r.milestone}% lost! Milestone unlocked!`, 'party');
      } else if (r.deltaKg !== null && r.deltaKg < 0) {
        confetti();
      }
      toast(`🐱 ${r.quip}`, 'party');
      return true;
    } catch (err) {
      toast(msg(err), 'error');
      return false;
    }
  }

  async function deleteWeighIn(id: string) {
    try {
      await call('DELETE', `/api/weighins/${id}`);
      await Promise.all([loadState(), loadFeed()]);
      toast('Weigh-in deleted. It never happened. 🤐');
    } catch (err) {
      toast(msg(err), 'error');
    }
  }

  async function post(body: string): Promise<boolean> {
    try {
      await call('POST', '/api/posts', { body });
      await loadFeed();
      return true;
    } catch (err) {
      toast(msg(err), 'error');
      return false;
    }
  }

  function react(postId: string, emoji: string) {
    if (!state) return;
    const me = state.me.id;
    setPosts((list) =>
      list.map((p) => {
        if (p.id !== postId) return p;
        const who = p.reactions[emoji] ?? [];
        const next = who.includes(me) ? who.filter((x) => x !== me) : [...who, me];
        return { ...p, reactions: { ...p.reactions, [emoji]: next } };
      }),
    );
    call('POST', `/api/posts/${postId}/react`, { emoji }).catch((err) => {
      toast(msg(err), 'error');
      loadFeed();
    });
  }

  async function deletePost(id: string) {
    try {
      await call('DELETE', `/api/posts/${id}`);
      setPosts((list) => list.filter((p) => p.id !== id));
    } catch (err) {
      toast(msg(err), 'error');
    }
  }

  async function logout() {
    if (!session) return;
    await api('POST', '/api/logout', {}, session.token).catch(() => {});
    dropSession(session.groupId);
    toast('Logged out. See you on the scale! 👋');
  }

  // --- Render ---------------------------------------------------------------------

  if (!session || welcome) {
    return (
      <>
        <Welcome
          sessions={sessions}
          initialCode={welcome?.code}
          initialLink={welcome?.link}
          onSignedIn={onSignedIn}
          onOpen={openClub}
        />
      </>
    );
  }

  const me = state?.members.find((m) => m.id === state.me.id);
  const unread = Boolean(posts[0] && posts[0].memberId !== state?.me.id && posts[0].createdAt > seenAt && tab !== 'feed');

  return (
    <div class="app">
      <header class="topbar">
        <button class="club-switch" onClick={() => setSwitcher(true)} aria-label="Switch club">
          <span class="club-emoji">{session.emoji}</span>
          <span class="club-name">{state?.group.name ?? session.groupName}</span>
          <span class="caret">▾</span>
        </button>
        {me && (
          <button class="plain" onClick={() => go('club')} aria-label="Your profile">
            <Avatar member={me} size={38} />
          </button>
        )}
      </header>

      <main class="content">
        {!state ? (
          loadError ? (
            <div class="card stack center">
              <p>😿 {loadError}</p>
              <button class="btn" onClick={loadState}>
                Try again
              </button>
            </div>
          ) : (
            <Spinner label="Warming up the scale…" />
          )
        ) : tab === 'home' ? (
          <Home state={state} onWeighIn={() => setWeighing(true)} onDeleteWeighIn={deleteWeighIn} goTo={go} />
        ) : tab === 'feed' ? (
          <Feed
            state={state}
            posts={posts}
            hasMore={hasMore}
            loadingMore={loadingMore}
            onLoadMore={loadMore}
            onPost={post}
            onReact={react}
            onDelete={deletePost}
          />
        ) : tab === 'board' ? (
          <Board state={state} call={call} />
        ) : (
          <Club
            state={state}
            call={call}
            drawing={drawing}
            onDraw={drawAvatar}
            refresh={loadState}
            onLogout={logout}
            onLeft={() => {
              dropSession(session.groupId);
              toast('You left the club. The door is always open. 🚪');
            }}
          />
        )}
      </main>

      <nav class="tabbar" aria-label="Main">
        <TabButton icon="🏠" label="Home" on={tab === 'home'} onClick={() => go('home')} />
        <TabButton icon="📣" label="Feed" on={tab === 'feed'} onClick={() => go('feed')} dot={unread} />
        <button class="scale-btn" onClick={() => state && setWeighing(true)} aria-label="Log a weigh-in">
          ⚖️
        </button>
        <TabButton icon="🏆" label="Board" on={tab === 'board'} onClick={() => go('board')} />
        <TabButton icon="👥" label="Club" on={tab === 'club'} onClick={() => go('club')} />
      </nav>

      {state && <WeighInSheet open={weighing} state={state} onClose={() => setWeighing(false)} onSave={saveWeighIn} />}

      <Sheet open={switcher} onClose={() => setSwitcher(false)} title="Your clubs">
        <div class="stack">
          {sessions.map((s) => (
            <button key={s.groupId} class={`club-row ${s.groupId === currentId ? 'current' : ''}`} onClick={() => openClub(s.groupId)}>
              <span class="club-emoji">{s.emoji}</span>
              <span class="grow">
                <strong>{s.groupName}</strong>
                <small class="muted-text">as {s.username}</small>
              </span>
              {s.groupId === currentId && <span class="pill">here</span>}
            </button>
          ))}
          <button
            class="btn ghost"
            onClick={() => {
              setSwitcher(false);
              setWelcome({});
            }}
          >
            ➕ Join or start another club
          </button>
        </div>
      </Sheet>

    </div>
  );
}

function TabButton({ icon, label, on, onClick, dot }: { icon: string; label: string; on: boolean; onClick: () => void; dot?: boolean }) {
  return (
    <button class={`tab ${on ? 'on' : ''}`} onClick={onClick} aria-current={on ? 'page' : undefined}>
      <span class="tab-icon">
        {icon}
        {dot && <i class="dot" />}
      </span>
      <span class="tab-label">{label}</span>
    </button>
  );
}
