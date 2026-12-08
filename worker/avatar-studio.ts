import { DurableObject } from 'cloudflare:workers';
import { generateAvatar } from './ai';
import { ApiError, db, type Env } from './lib';

export interface AvatarJob {
  status: 'drawing' | 'done' | 'failed';
  memberId: string;
  groupId: string;
  username: string;
  vibe: string;
  startedAt: number;
  finishedAt?: number;
  error?: string;
}

/** A job that has been "drawing" for this long has died somewhere; let the member retry. */
export const STALE_JOB_MS = 6 * 60 * 1000;

/**
 * Draws one member's AI avatar in the background (one instance per member).
 *
 * Kimi 3 takes from half a minute to a few minutes per avatar, longer than a phone
 * reliably keeps a request open. The work runs in an alarm, which keeps going when
 * the member locks their phone or leaves the page, and saves the result itself.
 */
export class AvatarStudio extends DurableObject<Env> {
  async start(job: Omit<AvatarJob, 'status' | 'startedAt'>): Promise<AvatarJob> {
    const current = await this.ctx.storage.get<AvatarJob>('job');
    if (current?.status === 'drawing' && Date.now() - current.startedAt < STALE_JOB_MS) return current;
    const next: AvatarJob = { ...job, status: 'drawing', startedAt: Date.now() };
    await this.ctx.storage.put('job', next);
    await this.ctx.storage.setAlarm(Date.now());
    return next;
  }

  async status(): Promise<AvatarJob | null> {
    return (await this.ctx.storage.get<AvatarJob>('job')) ?? null;
  }

  async alarm(): Promise<void> {
    const job = await this.ctx.storage.get<AvatarJob>('job');
    if (!job || job.status !== 'drawing') return;
    try {
      const svg = await generateAvatar(this.env, job.username, job.vibe);
      const sb = db(this.env);
      const saved = await sb.from('members').update({ avatar_svg: svg }).eq('id', job.memberId).select('id');
      if (saved.error) throw new ApiError(500, 'Could not save the avatar. Try again!');
      if (saved.data?.length) {
        await sb.from('posts').delete().eq('member_id', job.memberId).eq('kind', 'avatar');
        await sb.from('posts').insert({ group_id: job.groupId, member_id: job.memberId, kind: 'avatar', meta: { vibe: job.vibe } });
      }
      await this.ctx.storage.put('job', { ...job, status: 'done', finishedAt: Date.now() } satisfies AvatarJob);
    } catch (err) {
      const message = err instanceof ApiError ? err.message : 'The avatar artist tripped over the easel. Try again!';
      console.error('avatar job failed:', err instanceof Error ? err.message : String(err));
      await this.ctx.storage.put('job', { ...job, status: 'failed', error: message, finishedAt: Date.now() } satisfies AvatarJob);
    }
  }
}
