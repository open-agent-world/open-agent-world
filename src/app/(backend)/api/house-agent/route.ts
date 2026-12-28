import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { dayState, systemPrompt } from '@/libs/houseAgent/prompt';
import {
  dayRequest,
  decision,
  doorNames,
  endHour,
  furniture,
  gestureNames,
  places,
  shots,
  walkBounds,
} from '@/libs/houseAgent/protocol';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const error = (message: string, status = 400) => Response.json({ error: message }, { status });

function fromLocalApp(request: Request) {
  const origin = request.headers.get('origin');
  const host = request.headers.get('host');
  return (
    host &&
    /^(localhost|127\.0\.0\.1|\[::1])(:\d+)?$/.test(host) &&
    (!origin || origin === 'http://' + host || origin === 'https://' + host)
  );
}

export async function GET(request: Request) {
  if (!fromLocalApp(request)) return error('仅限本机同源访问', 403);
  // Only advertise readiness for a model we can check without exposing user config.
  const { HOUSE_AGENT_BASE_URL: base, HOUSE_AGENT_MODEL: model } = process.env;
  if (base !== 'http://127.0.0.1:18090/v1' || model !== 'qwen3-vl-4b')
    return Response.json({ localVision: false });
  try {
    const r = await fetch('http://127.0.0.1:18090/v1/models', {
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(1800),
    });
    const result = await r.json();
    const ready =
      r.ok &&
      result.models?.some(
        (m: { name: string; capabilities: string[] }) =>
          m.name === model && m.capabilities?.includes('multimodal'),
      );
    return Response.json({ localVision: true, ready: !!ready });
  } catch {
    return Response.json({ localVision: true, ready: false });
  }
}

export async function POST(request: Request) {
  if (!fromLocalApp(request)) return error('仅限本机同源访问', 403);
  if (
    !request.headers.get('content-type')?.startsWith('application/json') ||
    Number(request.headers.get('content-length')) > 420_000
  )
    return error('不支持的请求');
  const parsed = dayRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return error('画面或小屋状态无效，请重试');
  const {
    HOUSE_AGENT_BASE_URL: baseUrl,
    HOUSE_AGENT_MODEL: id,
    HOUSE_AGENT_API_KEY: apiKey,
  } = process.env;
  if (!baseUrl || !id || !apiKey) return error('尚未配置小屋实验的本地模型', 503);
  const data = parsed.data;
  const end = data.hour === endHour;
  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(55_000)]);
  try {
    // Keep the optional Node-only Pi runtime outside Next's client and server bundles.
    const path = join(process.cwd(), 'scripts', 'house-agent', 'decide.mjs');
    const url = pathToFileURL(path);
    if (process.env.NODE_ENV === 'development') {
      const { mtimeMs } = await stat(path);
      url.searchParams.set('v', String(mtimeMs));
    }
    const { decide } = await import(/* webpackIgnore: true */ url.href);
    const args = {
      baseUrl,
      apiKey,
      id,
      systemPrompt,
      state: dayState(data),
      recent: data.history.slice(-2).map(({ action }) => action.tool),
      jpeg: data.image.split(',')[1],
      end,
      doors: doorNames,
      gestures: gestureNames,
      furniture: Object.keys(furniture),
      places,
      shots: data.photosPaused ? [] : Object.keys(shots),
      walkBounds,
    };
    const action = decision.safeParse(await decide(args, signal));
    if (
      !action.success ||
      (action.data.tool === 'diary') !== end ||
      (data.photosPaused && action.data.tool === 'take_photo')
    )
      return error('没有收到可执行的动作，可以从这里重试', 502);
    return Response.json(action.data, { headers: { 'Cache-Control': 'no-store' } });
  } catch (cause) {
    if (signal.aborted) return error('本地模型等待超时，可继续这一天', 504);
    if ((cause as { code?: string })?.code === 'ERR_MODULE_NOT_FOUND')
      return error('请先运行 npm run house:setup 安装 Pi 引擎', 503);
    return error('小屋未能连接 Pi 或本地模型，请检查服务后重试', 502);
  }
}
