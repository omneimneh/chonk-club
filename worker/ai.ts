import { ApiError, type Env } from './lib';
import { sanitizeSvg } from './svg';

const SYSTEM = `You are an illustrator who draws adorable, funny cartoon avatars as hand-written SVG for a friendly weight-loss club app. Members see these avatars as small circles next to their posts, so they must read well at 40px and look delightful at 120px.

Output format:
- Reply with ONLY one <svg> element: xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128". No markdown fences, no explanation, no comments.
- Allowed elements: g, path, circle, ellipse, rect, line, polyline, polygon, defs, linearGradient, radialGradient, stop, clipPath. Nothing else: no text, no image, no style, no filter, no use, no script, no links.
- Put colors and strokes in attributes (fill, stroke, stroke-width, stroke-linecap, stroke-linejoin, opacity), never in style. Gradients are referenced as fill="url(#id)".
- Keep it under 7000 characters.

Composition:
- Fill the whole canvas with a soft pastel background (a flat color or a gentle radial gradient).
- The avatar is cropped to a circle, so keep the face and the important details inside the central circle of radius 54 around (64,64).
- One character, head and upper body, filling about 75% of the height, slightly chubby and round, facing the viewer.
- Make the face the star: big expressive eyes with white highlights, rosy cheeks, a clear happy or cheeky expression.

Style:
- Thick, consistent dark outlines (#2B2D42, stroke-width 2.5 to 3.5, round caps and joins) on the main shapes.
- Flat, harmonious colors (3 to 5 hues), plus a darker tint of each base color for simple shadow shapes and a lighter one for highlights, so it looks finished rather than flat clip art.
- Add 1 to 3 playful props or details that clearly sell the description, sized big enough to recognise.
- Clean geometry: symmetric where it should be, no stray shapes, nothing floating disconnected unless it is a sparkle or a sweat drop.

If the description is rude, hateful, sexual or not suitable for all ages, ignore it and draw a cute smiling potato wearing a tiny headband instead.`;

/** Reads an Anthropic-style event stream and returns the text the model wrote. */
async function readStream(res: Response): Promise<{ text: string; stopReason: string | null }> {
  const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let text = '';
  let stopReason: string | null = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    let nl: number;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      try {
        const event = JSON.parse(line.slice(5));
        if (event.type === 'content_block_delta' && event.delta?.type === 'text_delta') text += event.delta.text;
        else if (event.type === 'message_delta' && event.delta?.stop_reason) stopReason = event.delta.stop_reason;
        else if (event.type === 'error') throw new Error(event.error?.message ?? 'stream error');
      } catch (err) {
        if (err instanceof SyntaxError) continue;
        throw err;
      }
    }
  }
  return { text, stopReason };
}

/** Asks Kimi for an avatar and returns the sanitized SVG. */
export async function generateAvatar(env: Env, username: string, vibe: string): Promise<string> {
  if (!env.KIMI_API_KEY) throw new ApiError(503, 'The avatar artist is on vacation (no AI key configured).');

  const prompt = vibe
    ? `Draw the avatar for a club member named "${username}". Their vibe: ${vibe}`
    : `Draw the avatar for a club member named "${username}". Surprise us with a funny animal or food character.`;

  for (let attempt = 1; attempt <= 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120_000);
    try {
      const res = await fetch(`${env.KIMI_BASE_URL.replace(/\/$/, '')}/v1/messages`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'content-type': 'application/json',
          'x-api-key': env.KIMI_API_KEY,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: env.KIMI_MODEL,
          max_tokens: 12000,
          stream: true,
          output_config: { effort: env.KIMI_EFFORT || 'high' },
          system: SYSTEM,
          messages: [{ role: 'user', content: prompt }],
        }),
      });
      if (!res.ok) {
        console.error('kimi error:', res.status, (await res.text()).slice(0, 500));
        throw new ApiError(502, 'The avatar artist spilled the paint. Try again later!');
      }
      const { text, stopReason } = await readStream(res);
      const svg = sanitizeSvg(text);
      if (svg) return svg;
      console.warn('kimi returned unusable svg', { attempt, stopReason, length: text.length });
    } catch (err) {
      if (err instanceof ApiError) throw err;
      console.error('kimi request failed:', String(err));
      if (attempt === 2) throw new ApiError(502, 'The avatar artist fell asleep mid-sketch. Try again!');
    } finally {
      clearTimeout(timer);
    }
  }
  throw new ApiError(502, 'The avatar came out as abstract art. Try a different description!');
}
