import { buildMessages, requestSchema } from '@/libs/dialogue/companion';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const remote = process.env.COMPANION_BASE_URL?.replace(/\/+$/, '');
const base = remote || 'http://127.0.0.1:18089/v1';
const model = process.env.COMPANION_MODEL || 'qwen3-4b';

export async function GET() {
  const online = remote
    ? null
    : await fetch('http://127.0.0.1:18089/health', {
        cache: 'no-store',
        signal: AbortSignal.timeout(2000),
      })
        .then((res) => res.ok)
        .catch(() => false);
  return Response.json({
    model,
    local: !remote,
    online,
    host: remote && URL.canParse(remote) ? new URL(remote).host : undefined,
  });
}

export async function POST(request: Request) {
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  if (origin && origin !== 'http://' + host && origin !== 'https://' + host)
    return new Response(null, { status: 403 });
  if (
    !request.headers.get('content-type')?.startsWith('application/json') ||
    Number(request.headers.get('content-length')) > 120_000
  )
    return new Response(null, { status: 400 });
  const parsed = requestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return new Response('请检查输入内容', { status: 400 });
  try {
    const key = remote && process.env.COMPANION_API_KEY;
    const res = await fetch(base + '/chat/completions', {
      cache: 'no-store',
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.any([request.signal, AbortSignal.timeout(75_000)]),
      headers: {
        'content-type': 'application/json',
        ...(key ? { Authorization: 'Bearer ' + key } : {}),
      },
      body: JSON.stringify({
        model,
        messages: buildMessages(parsed.data),
        temperature: 0.74,
        top_p: 0.9,
        max_tokens: 300,
        stream: true,
      }),
    });
    if (!res.ok || !res.body)
      return new Response('对话服务暂不可用，请检查模型设置', { status: 502 });
    return new Response(res.body, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store, no-transform',
        'X-Accel-Buffering': 'no',
      },
    });
  } catch {
    return new Response(
      remote
        ? '模型服务连接失败，请检查服务地址'
        : '本地模型尚未就绪，请稍后重试或在设置中查看启动方式',
      { status: 503 },
    );
  }
}
