import { Hono, type Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { STALE_JOB_MS, type AvatarJob } from './avatar-studio';
import {
  addDays,
  ApiError,
  check,
  cleanEmoji,
  cleanGroupName,
  cleanText,
  cleanUsername,
  cleanWeight,
  clientIpHash,
  clientToday,
  db,
  dayKey,
  hourKey,
  monthKey,
  normalizeCode,
  randomCode,
  randomToken,
  sha256,
  takeQuota,
  cleanSecret,
  secretHash,
  type Env,
} from './lib';
import { quipFor } from './quips';
import { MILESTONES, memberStats, publicStats, type MemberRow, type WeighInRow } from './stats';

interface GroupRow {
  id: string;
  name: string;
  emoji: string;
  invite_code: string;
  created_at: string;
}

type Vars = { member: MemberRow; group: GroupRow; tokenHash: string };
type C = Context<{ Bindings: Env; Variables: Vars }>;

const REACTIONS = ['🔥', '💪', '😂', '🍩', '👏', '😱'];
const MAX_MEMBERS = 50;
const LINK_TTL_MS = 15 * 60 * 1000;
const RESCUE_TTL_MS = 24 * 3600 * 1000;

const app = new Hono<{ Bindings: Env; Variables: Vars }>();

app.onError((err, c) => {
  if (err instanceof ApiError) return c.json({ error: err.message }, err.status);
  console.error('unhandled error:', err instanceof Error ? err.stack : String(err));
  return c.json({ error: 'Something broke. The cat knocked it off the table. 🐈' }, 500);
});

app.use('/api/*', async (c, next) => {
  await next();
  c.header('cache-control', 'no-store');
  c.header('x-content-type-options', 'nosniff');
  c.header('referrer-policy', 'no-referrer');
});

// --- Helpers ----------------------------------------------------------------------

async function readBody(c: C): Promise<Record<string, unknown>> {
  const length = Number(c.req.header('content-length') ?? 0);
  if (length > 32_000) throw new ApiError(413, 'That is a chonky request. Trim it down.');
  try {
    const body = await c.req.json();
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
  } catch {
    throw new ApiError(400, 'Could not read that request.');
  }
}

const formatCode = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;

async function startSession(env: Env, memberId: string): Promise<string> {
  const token = randomToken();
  check(await db(env).from('sessions').insert({ token_hash: await sha256(token), member_id: memberId }), 'session');
  return token;
}

const auth = createMiddleware<{ Bindings: Env; Variables: Vars }>(async (c, next) => {
  const header = c.req.header('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token || token.length > 100) throw new ApiError(401, 'Join a club first.');
  const tokenHash = await sha256(token);
  const sb = db(c.env);
  const row = check(
    await sb
      .from('sessions')
      .select('token_hash, last_seen_at, member:members!inner(*, group:groups!inner(*))')
      .eq('token_hash', tokenHash)
      .maybeSingle(),
    'auth',
  ) as unknown as { last_seen_at: string; member: MemberRow & { group: GroupRow } } | null;
  if (!row) throw new ApiError(401, 'You are signed out of this club (or were removed from it).');

  const { group, ...member } = row.member;
  c.set('member', member);
  c.set('group', group);
  c.set('tokenHash', tokenHash);

  if (Date.now() - Date.parse(row.last_seen_at) > 3600_000) {
    const now = new Date().toISOString();
    c.executionCtx.waitUntil(
      Promise.all([
        sb.from('sessions').update({ last_seen_at: now }).eq('token_hash', tokenHash),
        sb.from('members').update({ last_seen_at: now }).eq('id', member.id),
      ]),
    );
  }
  await next();
});

const adminOnly = createMiddleware<{ Bindings: Env; Variables: Vars }>(async (c, next) => {
  if (!c.get('member').is_admin) throw new ApiError(403, 'Only club admins can do that. 👑');
  await next();
});

const studio = (c: C) => c.env.AVATARS.get(c.env.AVATARS.idFromName(c.get('member').id));

function publicJob(job: AvatarJob | null) {
  if (!job) return { status: 'idle' as const };
  const stale = job.status === 'drawing' && Date.now() - job.startedAt > STALE_JOB_MS;
  return {
    status: stale ? ('failed' as const) : job.status,
    startedAt: new Date(job.startedAt).toISOString(),
    finishedAt: job.finishedAt ? new Date(job.finishedAt).toISOString() : null,
    error: stale ? 'The avatar artist wandered off. Try again!' : (job.error ?? null),
  };
}

async function writeQuota(c: C, kind: string, limit: number) {
  const ok = await takeQuota(c.env, [[`${kind}:m:${c.get('member').id}:h:${hourKey()}`, limit]]);
  if (!ok) throw new ApiError(429, 'Easy there, speedy! Take a breather and try again in a bit.');
}

async function ipQuota(c: C, kind: string, perHour: number, perDay: number, message: string) {
  const ip = await clientIpHash(c.req.raw, c.env);
  const ok = await takeQuota(c.env, [
    [`${kind}:ip:${ip}:h:${hourKey()}`, perHour],
    [`${kind}:ip:${ip}:d:${dayKey()}`, perDay],
  ]);
  if (!ok) throw new ApiError(429, message);
}

// --- Public: start, join, redeem a login code -------------------------------------

app.get('/api/health', (c) => c.json({ ok: true }));

app.post('/api/groups', async (c) => {
  const b = await readBody(c);
  const name = cleanGroupName(b.groupName);
  const username = cleanUsername(b.username);
  const emoji = cleanEmoji(b.emoji, '🐱');
  const secret = cleanSecret(b.secret);
  if (!secret) throw new ApiError(400, 'Pick three emojis for your secret combo.');
  await ipQuota(c, 'create', 5, 10, 'Whoa, club tycoon! You can start more clubs tomorrow.');

  const sb = db(c.env);
  let group: GroupRow | null = null;
  for (let i = 0; i < 4 && !group; i++) {
    const r = await sb.from('groups').insert({ name, emoji, invite_code: randomCode(8) }).select().single();
    if (!r.error) group = r.data as GroupRow;
    else if (r.error.code !== '23505') check(r, 'create group');
  }
  if (!group) throw new ApiError(500, 'Could not mint an invite code. Try again.');

  const memberId = crypto.randomUUID();
  const member = check(
    await sb
      .from('members')
      .insert({ id: memberId, group_id: group.id, username, is_admin: true, secret_hash: await secretHash(memberId, secret) })
      .select()
      .single(),
    'create member',
  ) as MemberRow;
  check(await sb.from('posts').insert({ group_id: group.id, member_id: member.id, kind: 'join', meta: { founder: true } }), 'post');
  return c.json({ token: await startSession(c.env, member.id), groupId: group.id });
});

app.post('/api/join', async (c) => {
  const b = await readBody(c);
  const code = normalizeCode(b.code);
  const username = cleanUsername(b.username);
  const secret = cleanSecret(b.secret);
  await ipQuota(c, 'join', 20, 60, 'Too many tries. The bouncer needs a minute. 🕶️');
  if (code.length !== 8) throw new ApiError(404, 'Invite codes look like ABCD-EFGH. Double-check it? 🧐');

  const sb = db(c.env);
  const group = check(await sb.from('groups').select('*').eq('invite_code', code).maybeSingle(), 'find group') as GroupRow | null;
  if (!group) throw new ApiError(404, 'No club with that code. Double-check it? 🧐');

  // Members are trusted not to impersonate each other: the invite code and a name that
  // is already taken log back in as that member, behind their secret combo if they set one.
  const members = check(await sb.from('members').select('id, username, secret_hash').eq('group_id', group.id), 'members') as Pick<
    MemberRow,
    'id' | 'username' | 'secret_hash'
  >[];
  const existing = members.find((m) => m.username.toLowerCase() === username.toLowerCase());
  if (existing) {
    if (existing.secret_hash) {
      if (!secret) return c.json({ needSecret: 'existing', username: existing.username });
      const ok = await takeQuota(c.env, [
        [`secret:m:${existing.id}:h:${hourKey()}`, 6],
        [`secret:m:${existing.id}:d:${dayKey()}`, 15],
      ]);
      if (!ok) throw new ApiError(429, `Too many wrong combos for ${existing.username}. Try again later, or ask an admin for a rescue code.`);
      if ((await secretHash(existing.id, secret)) !== existing.secret_hash) {
        throw new ApiError(403, `That’s not ${existing.username}’s secret combo. 🙅`);
      }
    }
    return c.json({ token: await startSession(c.env, existing.id), groupId: group.id, rejoined: true });
  }

  if (members.length >= MAX_MEMBERS) throw new ApiError(409, `This club is full (${MAX_MEMBERS} members max).`);
  if (!secret) return c.json({ needSecret: 'new' });

  const memberId = crypto.randomUUID();
  const r = await sb
    .from('members')
    .insert({ id: memberId, group_id: group.id, username, secret_hash: await secretHash(memberId, secret) })
    .select()
    .single();
  if (r.error?.code === '23505') throw new ApiError(409, 'Someone just grabbed that name. Try again!');
  const member = check(r, 'join') as MemberRow;
  check(await sb.from('posts').insert({ group_id: group.id, member_id: member.id, kind: 'join', meta: {} }), 'post');
  return c.json({ token: await startSession(c.env, member.id), groupId: group.id });
});

app.post('/api/link/redeem', async (c) => {
  const b = await readBody(c);
  const code = normalizeCode(b.code);
  await ipQuota(c, 'redeem', 20, 60, 'Too many tries. The bouncer needs a minute. 🕶️');
  if (code.length !== 8) throw new ApiError(404, 'That code is invalid or expired.');

  const sb = db(c.env);
  const claimed = check(
    await sb.from('link_codes').delete().eq('code_hash', await sha256(`link:${code}`)).gt('expires_at', new Date().toISOString()).select('member_id'),
    'redeem',
  ) as { member_id: string }[];
  if (!claimed.length) {
    // A common mix-up: the club's invite code typed here. Send them to the join form instead.
    const club = check(await sb.from('groups').select('id').eq('invite_code', code).maybeSingle(), 'invite check');
    if (club) return c.json({ isInvite: true });
    throw new ApiError(404, 'That code is invalid or expired.');
  }

  const member = check(await sb.from('members').select('id, group_id').eq('id', claimed[0].member_id).maybeSingle(), 'member') as
    | { id: string; group_id: string }
    | null;
  if (!member) throw new ApiError(404, 'That member no longer exists.');
  return c.json({ token: await startSession(c.env, member.id), groupId: member.group_id });
});

// --- The club ---------------------------------------------------------------------

app.get('/api/state', auth, async (c) => {
  const me = c.get('member');
  const group = c.get('group');
  const today = clientToday(c.req.query('today'));
  const sb = db(c.env);

  const [members, weighIns] = await Promise.all([
    sb.from('members').select('*').eq('group_id', group.id).order('created_at'),
    sb.from('weigh_ins').select('id, member_id, logged_on, weight_kg').eq('group_id', group.id).order('logged_on').limit(20000),
  ]);
  const memberRows = check(members, 'members') as MemberRow[];
  const logs = check(weighIns, 'weigh-ins') as WeighInRow[];

  const byMember = new Map<string, WeighInRow[]>();
  for (const w of logs) byMember.set(w.member_id, [...(byMember.get(w.member_id) ?? []), w]);

  return c.json({
    today,
    group: { id: group.id, name: group.name, emoji: group.emoji, inviteCode: formatCode(group.invite_code), createdAt: group.created_at },
    me: {
      id: me.id,
      username: me.username,
      isAdmin: me.is_admin,
      unit: me.unit,
      startKg: me.start_kg === null ? null : Number(me.start_kg),
      goalKg: me.goal_kg === null ? null : Number(me.goal_kg),
      shareWeights: me.share_weights,
      hasSecret: Boolean(me.secret_hash),
    },
    members: memberRows.map((m) => {
      const stats = memberStats(m, byMember.get(m.id) ?? [], today);
      return {
        id: m.id,
        username: m.username,
        isAdmin: m.is_admin,
        avatarSeed: m.avatar_seed,
        avatarSvg: m.avatar_svg,
        sharesWeights: m.share_weights,
        joinedAt: m.created_at,
        lastSeenAt: m.last_seen_at,
        goalReached: Boolean(m.goal_reached_at),
        stats: m.id === me.id ? stats : publicStats(stats, m.share_weights),
      };
    }),
    myWeighIns: (byMember.get(me.id) ?? []).map((w) => ({ id: w.id, date: w.logged_on, kg: Number(w.weight_kg) })),
  });
});

app.get('/api/feed', auth, async (c) => {
  const me = c.get('member');
  const group = c.get('group');
  const before = c.req.query('before');
  const sb = db(c.env);

  let query = sb
    .from('posts')
    .select('id, member_id, kind, body, meta, created_at')
    .eq('group_id', group.id)
    .order('created_at', { ascending: false })
    .limit(30);
  if (before && !Number.isNaN(Date.parse(before))) query = query.lt('created_at', before);

  const [postsResult, sharersResult] = await Promise.all([query, sb.from('members').select('id, share_weights').eq('group_id', group.id)]);
  const posts = check(postsResult, 'feed') as {
    id: string;
    member_id: string | null;
    kind: string;
    body: string | null;
    meta: Record<string, unknown>;
    created_at: string;
  }[];
  const shares = new Map((check(sharersResult, 'sharers') as { id: string; share_weights: boolean }[]).map((m) => [m.id, m.share_weights]));

  const reactions = posts.length
    ? (check(
        await sb.from('reactions').select('post_id, member_id, emoji').in('post_id', posts.map((p) => p.id)),
        'reactions',
      ) as { post_id: string; member_id: string; emoji: string }[])
    : [];

  return c.json({
    hasMore: posts.length === 30,
    posts: posts.map((p) => {
      const meta = { ...p.meta };
      if (p.member_id !== me.id && !shares.get(p.member_id ?? '')) {
        delete meta.weightKg;
        delete meta.deltaKg;
        delete meta.lostKg;
      }
      const grouped: Record<string, string[]> = {};
      for (const r of reactions) if (r.post_id === p.id) (grouped[r.emoji] ??= []).push(r.member_id);
      return { id: p.id, memberId: p.member_id, kind: p.kind, body: p.body, meta, createdAt: p.created_at, reactions: grouped };
    }),
  });
});

// A week-by-week table for the shareable leaderboard image. Percentages for everyone (every
// member sees them anyway); kilos only for members who chose to share their weights.
app.get('/api/report', auth, async (c) => {
  const group = c.get('group');
  const today = clientToday(c.req.query('today'));
  const count = Math.min(12, Math.max(2, Math.round(Number(c.req.query('weeks')) || 6)));
  const sb = db(c.env);
  const [members, weighIns] = await Promise.all([
    sb.from('members').select('*').eq('group_id', group.id).order('created_at'),
    sb.from('weigh_ins').select('id, member_id, logged_on, weight_kg').eq('group_id', group.id).order('logged_on').limit(20000),
  ]);
  const memberRows = check(members, 'members') as MemberRow[];
  const logs = check(weighIns, 'weigh-ins') as WeighInRow[];

  // Weeks run Monday to Sunday; the last one is this week so far.
  const monday = addDays(today, -((new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7));
  const firstDay = [group.created_at.slice(0, 10), ...logs.map((l) => l.logged_on)].sort()[0];
  const weeks: { start: string; end: string }[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const start = addDays(monday, -7 * i);
    const end = i === 0 ? today : addDays(start, 6);
    if (end >= firstDay) weeks.push({ start, end });
  }

  const round = (n: number) => Math.round(n * 100) / 100;
  const rows = memberRows.map((m) => {
    const mine = logs.filter((l) => l.member_id === m.id).map((l) => ({ date: l.logged_on, kg: Number(l.weight_kg) }));
    const stats = memberStats(m, logs.filter((l) => l.member_id === m.id), today);
    const startKg = stats.startKg;
    // Each cell is that week's loss as a % of the starting weight, so the cells add up to the total.
    const lostKg = weeks.map((w) => {
      if (startKg === null) return null;
      const inWeek = mine.filter((l) => l.date >= w.start && l.date <= w.end);
      if (!inWeek.length) return null;
      const before = mine.filter((l) => l.date < w.start).pop();
      return (before?.kg ?? startKg) - inWeek[inWeek.length - 1].kg;
    });
    const cells = lostKg.map((kg) => (kg === null || startKg === null ? null : round((kg / startKg) * 100)));
    const shared = m.share_weights
      ? { cellsKg: lostKg.map((kg) => (kg === null ? null : round(kg))), totalKg: stats.lostKg, currentKg: stats.currentKg }
      : {};
    return { memberId: m.id, cells, totalPct: stats.lostPct, logs: stats.logs, ...shared };
  });

  return c.json({ today, weeks, rows });
});

app.post('/api/weighins', auth, async (c) => {
  const me = c.get('member');
  const group = c.get('group');
  const b = await readBody(c);
  const unit = b.unit === 'lb' || b.unit === 'kg' ? b.unit : me.unit;
  const kg = cleanWeight(b.weight, unit);
  if (kg === null) throw new ApiError(400, 'How much do you weigh? The scale needs a number.');
  const today = clientToday(b.today);
  const date = typeof b.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : today;
  if (date > today || date < addDays(today, -90)) throw new ApiError(400, 'Pick a date from the last 90 days (no time travel).');
  const note = cleanText(b.note, 280);
  await writeQuota(c, 'weighin', 60);

  const sb = db(c.env);
  const existing = check(
    await sb.from('weigh_ins').select('id, member_id, logged_on, weight_kg').eq('member_id', me.id),
    'my weigh-ins',
  ) as WeighInRow[];

  check(
    await sb
      .from('weigh_ins')
      .upsert({ group_id: group.id, member_id: me.id, logged_on: date, weight_kg: kg }, { onConflict: 'member_id,logged_on' }),
    'save weigh-in',
  );

  const others = existing.filter((w) => w.logged_on !== date);
  const previous = others.filter((w) => w.logged_on < date).sort((a, b2) => b2.logged_on.localeCompare(a.logged_on))[0];
  const isLatest = !others.some((w) => w.logged_on > date);
  const deltaKg = previous ? Math.round((kg - Number(previous.weight_kg)) * 100) / 100 : null;
  const deltaPct = previous ? Math.round(((kg - Number(previous.weight_kg)) / Number(previous.weight_kg)) * 10000) / 100 : null;
  const stats = memberStats(me, [...others, { id: '', member_id: me.id, logged_on: date, weight_kg: kg }], today);
  const quip = quipFor(deltaKg);

  await sb.from('posts').delete().eq('member_id', me.id).eq('kind', 'weighin').eq('meta->>date', date);
  check(
    await sb.from('posts').insert({
      group_id: group.id,
      member_id: me.id,
      kind: 'weighin',
      body: note || null,
      meta: { date, weightKg: kg, deltaKg, deltaPct, lostKg: stats.lostKg, lostPct: stats.lostPct, quip, first: !previous, backdated: !isLatest || date !== today },
    }),
    'weigh-in post',
  );

  // Milestones and goals are celebrated once, when the newest weigh-in crosses them.
  let milestone: number | null = null;
  let goalReached = false;
  if (isLatest && stats.lostPct !== null) {
    const reached = MILESTONES.filter((m) => m <= (stats.lostPct ?? 0)).pop() ?? 0;
    if (reached > Number(me.milestone_pct)) {
      milestone = reached;
      await sb.from('members').update({ milestone_pct: reached }).eq('id', me.id);
      await sb.from('posts').insert({ group_id: group.id, member_id: me.id, kind: 'milestone', meta: { pct: reached } });
    }
    if (stats.goalKg !== null && stats.currentKg !== null && stats.currentKg <= stats.goalKg && !me.goal_reached_at) {
      goalReached = true;
      await sb.from('members').update({ goal_reached_at: new Date().toISOString() }).eq('id', me.id);
      await sb.from('posts').insert({ group_id: group.id, member_id: me.id, kind: 'milestone', meta: { goal: true } });
    }
  }

  return c.json({ ok: true, quip, deltaKg, milestone, goalReached });
});

app.delete('/api/weighins/:id', auth, async (c) => {
  const me = c.get('member');
  const sb = db(c.env);
  const removed = check(
    await sb.from('weigh_ins').delete().eq('id', c.req.param('id')).eq('member_id', me.id).select('logged_on'),
    'delete weigh-in',
  ) as { logged_on: string }[];
  if (!removed.length) throw new ApiError(404, 'That weigh-in is already gone.');
  await sb.from('posts').delete().eq('member_id', me.id).eq('kind', 'weighin').eq('meta->>date', removed[0].logged_on);
  return c.json({ ok: true });
});

app.post('/api/posts', auth, async (c) => {
  const me = c.get('member');
  const b = await readBody(c);
  const body = cleanText(b.body, 500);
  if (!body) throw new ApiError(400, 'Say something! Even "hi" counts.');
  await writeQuota(c, 'post', 40);
  check(await db(c.env).from('posts').insert({ group_id: c.get('group').id, member_id: me.id, kind: 'text', body }), 'post');
  return c.json({ ok: true });
});

app.delete('/api/posts/:id', auth, async (c) => {
  const me = c.get('member');
  let query = db(c.env).from('posts').delete().eq('id', c.req.param('id')).eq('group_id', c.get('group').id);
  if (!me.is_admin) query = query.eq('member_id', me.id);
  const removed = check(await query.select('id'), 'delete post') as unknown[];
  if (!removed.length) throw new ApiError(404, 'Nothing to delete there.');
  return c.json({ ok: true });
});

app.post('/api/posts/:id/react', auth, async (c) => {
  const me = c.get('member');
  const b = await readBody(c);
  const emoji = typeof b.emoji === 'string' ? b.emoji : '';
  if (!REACTIONS.includes(emoji)) throw new ApiError(400, 'Unknown reaction.');
  await writeQuota(c, 'react', 300);
  const sb = db(c.env);
  const post = check(await sb.from('posts').select('id').eq('id', c.req.param('id')).eq('group_id', c.get('group').id).maybeSingle(), 'post');
  if (!post) throw new ApiError(404, 'That post is gone.');

  const removed = check(
    await sb.from('reactions').delete().eq('post_id', c.req.param('id')).eq('member_id', me.id).eq('emoji', emoji).select('emoji'),
    'unreact',
  ) as unknown[];
  if (!removed.length) {
    const r = await sb.from('reactions').insert({ post_id: c.req.param('id'), member_id: me.id, emoji });
    if (r.error && r.error.code !== '23505') check(r, 'react');
  }
  return c.json({ ok: true, active: !removed.length });
});

// --- Me ---------------------------------------------------------------------------

app.patch('/api/me', auth, async (c) => {
  const me = c.get('member');
  const b = await readBody(c);
  const update: Record<string, unknown> = {};
  const unit = b.unit === 'lb' || b.unit === 'kg' ? b.unit : me.unit;
  if (b.unit !== undefined) update.unit = unit;
  if (b.username !== undefined) update.username = cleanUsername(b.username);
  if (b.startWeight !== undefined) update.start_kg = cleanWeight(b.startWeight, unit, 'Start weight');
  if (b.goalWeight !== undefined) {
    update.goal_kg = cleanWeight(b.goalWeight, unit, 'Goal weight');
    update.goal_reached_at = null;
  }
  if (typeof b.shareWeights === 'boolean') update.share_weights = b.shareWeights;
  const secret = cleanSecret(b.secret);
  if (secret) update.secret_hash = await secretHash(me.id, secret);
  if (!Object.keys(update).length) return c.json({ ok: true });

  const r = await db(c.env).from('members').update(update).eq('id', me.id);
  if (r.error?.code === '23505') throw new ApiError(409, 'Someone in this club already has that name.');
  check(r, 'update me');
  return c.json({ ok: true });
});

app.post('/api/me/avatar', auth, async (c) => {
  const me = c.get('member');
  const b = await readBody(c);
  const vibe = cleanText(b.vibe, 160);
  const running = await studio(c).status();
  if (running?.status === 'drawing' && Date.now() - running.startedAt < STALE_JOB_MS) {
    return c.json(publicJob(running), 202);
  }
  const ip = await clientIpHash(c.req.raw, c.env);
  const day = dayKey();
  const month = monthKey();
  const limit = (v: string, fallback: number) => Number(v) || fallback;
  const ok = await takeQuota(c.env, [
    [`ai:ip:${ip}:d:${day}`, limit(c.env.AI_LIMIT_IP_DAY, 5)],
    [`ai:ip:${ip}:m:${month}`, limit(c.env.AI_LIMIT_IP_MONTH, 30)],
    [`ai:m:${me.id}:d:${day}`, limit(c.env.AI_LIMIT_MEMBER_DAY, 5)],
    [`ai:all:d:${day}`, limit(c.env.AI_LIMIT_GLOBAL_DAY, 150)],
    [`ai:all:m:${month}`, limit(c.env.AI_LIMIT_GLOBAL_MONTH, 2000)],
  ]);
  if (!ok) throw new ApiError(429, 'The avatar oven needs to cool down. 🔥 Bake more tomorrow!');

  const job = await studio(c).start({ memberId: me.id, groupId: c.get('group').id, username: me.username, vibe });
  return c.json(publicJob(job), 202);
});

app.get('/api/me/avatar', auth, async (c) => c.json(publicJob(await studio(c).status())));

app.post('/api/me/avatar/shuffle', auth, async (c) => {
  await writeQuota(c, 'shuffle', 120);
  const seed = randomCode(10).toLowerCase();
  check(await db(c.env).from('members').update({ avatar_seed: seed, avatar_svg: null }).eq('id', c.get('member').id), 'shuffle');
  return c.json({ seed });
});

app.post('/api/me/link', auth, async (c) => {
  await writeQuota(c, 'link', 10);
  const me = c.get('member');
  const code = randomCode(8);
  const sb = db(c.env);
  await sb.from('link_codes').delete().eq('member_id', me.id);
  const expiresAt = new Date(Date.now() + LINK_TTL_MS).toISOString();
  check(await sb.from('link_codes').insert({ code_hash: await sha256(`link:${code}`), member_id: me.id, expires_at: expiresAt }), 'link');
  return c.json({ code: formatCode(code), expiresAt });
});

app.post('/api/logout', auth, async (c) => {
  await db(c.env).from('sessions').delete().eq('token_hash', c.get('tokenHash'));
  return c.json({ ok: true });
});

app.delete('/api/me', auth, async (c) => {
  const me = c.get('member');
  const group = c.get('group');
  const sb = db(c.env);
  const others = check(
    await sb.from('members').select('id, is_admin').eq('group_id', group.id).neq('id', me.id).order('created_at'),
    'others',
  ) as { id: string; is_admin: boolean }[];
  if (!others.length) {
    check(await sb.from('groups').delete().eq('id', group.id), 'delete group');
  } else {
    if (me.is_admin && !others.some((o) => o.is_admin)) {
      await sb.from('members').update({ is_admin: true }).eq('id', others[0].id);
    }
    check(await sb.from('members').delete().eq('id', me.id), 'leave');
  }
  return c.json({ ok: true });
});

// --- Admin ------------------------------------------------------------------------

app.post('/api/admin/invite/rotate', auth, adminOnly, async (c) => {
  const sb = db(c.env);
  for (let i = 0; i < 4; i++) {
    const code = randomCode(8);
    const r = await sb.from('groups').update({ invite_code: code }).eq('id', c.get('group').id);
    if (!r.error) return c.json({ inviteCode: formatCode(code) });
    if (r.error.code !== '23505') check(r, 'rotate');
  }
  throw new ApiError(500, 'Could not mint a new code. Try again.');
});

app.patch('/api/admin/group', auth, adminOnly, async (c) => {
  const b = await readBody(c);
  const update: Record<string, string> = {};
  if (b.name !== undefined) update.name = cleanGroupName(b.name);
  if (b.emoji !== undefined) update.emoji = cleanEmoji(b.emoji, c.get('group').emoji);
  if (Object.keys(update).length) check(await db(c.env).from('groups').update(update).eq('id', c.get('group').id), 'group');
  return c.json({ ok: true });
});

async function targetMember(c: C): Promise<{ id: string; is_admin: boolean }> {
  const id = c.req.param('id') ?? '';
  if (id === c.get('member').id) throw new ApiError(400, 'Use your own profile settings for that.');
  const m = check(
    await db(c.env).from('members').select('id, is_admin').eq('id', id).eq('group_id', c.get('group').id).maybeSingle(),
    'target',
  ) as { id: string; is_admin: boolean } | null;
  if (!m) throw new ApiError(404, 'No such member in this club.');
  return m;
}

app.post('/api/admin/members/:id/rescue', auth, adminOnly, async (c) => {
  const target = await targetMember(c);
  await writeQuota(c, 'rescue', 20);
  const code = randomCode(8);
  const sb = db(c.env);
  await sb.from('link_codes').delete().eq('member_id', target.id);
  const expiresAt = new Date(Date.now() + RESCUE_TTL_MS).toISOString();
  check(await sb.from('link_codes').insert({ code_hash: await sha256(`link:${code}`), member_id: target.id, expires_at: expiresAt }), 'rescue');
  return c.json({ code: formatCode(code), expiresAt });
});

app.post('/api/admin/members/:id/admin', auth, adminOnly, async (c) => {
  const target = await targetMember(c);
  const b = await readBody(c);
  check(await db(c.env).from('members').update({ is_admin: b.isAdmin === true }).eq('id', target.id), 'admin');
  return c.json({ ok: true });
});

app.delete('/api/admin/members/:id', auth, adminOnly, async (c) => {
  const target = await targetMember(c);
  check(await db(c.env).from('members').delete().eq('id', target.id), 'remove');
  return c.json({ ok: true });
});

app.all('/api/*', (c) => c.json({ error: 'Not found.' }, 404));
// Hashed build files. A file from an older deploy is gone: answer 404 instead of the
// single-page fallback, which would hand the browser HTML (cached for a year) where it
// expects a script, leaving a blank page.
app.get('/assets/*', async (c) => {
  const res = await c.env.ASSETS.fetch(c.req.raw);
  if (!res.ok || (res.headers.get('content-type') ?? '').includes('text/html')) {
    return c.text('Not found', 404, { 'cache-control': 'no-store' });
  }
  const out = new Response(res.body, res);
  out.headers.set('cache-control', 'public, max-age=31536000, immutable');
  return out;
});

app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw));

export { AvatarStudio } from './avatar-studio';

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledController, env: Env) {
    const { error } = await db(env).rpc('cleanup');
    if (error) console.error('cleanup failed:', error.message);
  },
} satisfies ExportedHandler<Env>;
