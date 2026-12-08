import { ApiError, type Env } from './lib';
import { sanitizeSvg } from './svg';

const SYSTEM = `You draw tiny, cute, funny cartoon avatars as SVG for a friendly weight-loss club app.

Rules:
- Reply with ONLY one <svg> element. No markdown, no explanation, no comments.
- Use viewBox="0 0 128 128" and xmlns="http://www.w3.org/2000/svg".
- Allowed elements: g, path, circle, ellipse, rect, line, polyline, polygon, defs, linearGradient, radialGradient, stop, clipPath. No text, no images, no style blocks, no scripts, no links.
- Use attributes (fill, stroke, stroke-width...) instead of style.
- Style: a pastel background circle filling the canvas, one chubby round character in the center, thick rounded dark outlines (#2B2D42, stroke-width 3), big friendly eyes, rosy cheeks, flat colors, a playful detail that matches the description.
- Keep it under 3000 characters.
- If the description is rude, hateful or not suitable for all ages, draw a cute smiling potato instead.`;

/** Asks Kimi for an avatar and returns the sanitized SVG. */
export async function generateAvatar(env: Env, username: string, vibe: string): Promise<string> {
  if (!env.KIMI_API_KEY) throw new ApiError(503, 'The avatar artist is on vacation (no AI key configured).');

  const prompt = vibe
    ? `Avatar for a club member named "${username}". Their vibe: ${vibe}`
    : `Avatar for a club member named "${username}". Surprise me with a funny animal or food character.`;

  let attempt = 0;
  while (attempt < 2) {
    attempt += 1;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 55_000);
    let res: Response;
    try {
      res = await fetch(`${env.KIMI_BASE_URL.replace(/\/$/, '')}/v1/messages`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'content-type': 'application/json',
          'x-api-key': env.KIMI_API_KEY,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: env.KIMI_MODEL,
          max_tokens: 3500,
          thinking: { type: 'disabled' },
          system: SYSTEM,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
    } catch (err) {
      clearTimeout(timer);
      console.error('kimi fetch failed:', String(err));
      throw new ApiError(502, 'The avatar artist fell asleep mid-sketch. Try again!');
    }
    clearTimeout(timer);

    if (!res.ok) {
      console.error('kimi error:', res.status, (await res.text()).slice(0, 500));
      throw new ApiError(502, 'The avatar artist spilled the paint. Try again later!');
    }
    const body = (await res.json()) as { content?: { type: string; text?: string }[] };
    const text = (body.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('');
    const svg = sanitizeSvg(text);
    if (svg) return svg;
    console.warn('kimi returned unusable svg, attempt', attempt);
  }
  throw new ApiError(502, 'The avatar came out as abstract art. Try a different description!');
}
