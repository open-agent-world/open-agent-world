import { z } from 'zod';

export const requestSchema = z
  .object({
    name: z.string().trim().min(1).max(28),
    persona: z.string().max(320),
    room: z.string().max(32),
    activity: z.string().max(64).optional(),
    notes: z.array(z.string().max(120)).max(16),
    lines: z
      .array(
        z.object({ role: z.enum(['user', 'assistant']), text: z.string().trim().min(1).max(1600) }),
      )
      .min(1)
      .max(24),
  })
  .refine((data) => data.lines.at(-1)?.role === 'user');

export type RequestData = z.infer<typeof requestSchema>;

export function buildMessages(data: RequestData) {
  let remaining = 3800;
  const history = [];
  for (const line of [...data.lines].reverse()) {
    if (line.text.length > remaining) break;
    remaining -= line.text.length;
    history.unshift({ role: line.role, content: line.text });
  }
  const system = [
    '你是' + data.name + '，住在用户眼前的虚拟小屋里，是个细心、真诚、有一点俏皮的 AI 伙伴。',
    '当作面对面的自然闲聊，优先回应对方刚才的话，不要每次反问。用对方的语言，通常一到三句话，尽量不超过 80 字。不要输出角色名、动作描写、括号旁白、Markdown 或思考过程。',
    '能陪人聊天、讲短故事和一起想办法。只描述界面真实提供的功能。不能声称你能看见、听见用户或替用户在现实中执行动作。不要捏造共同经历，不引导依赖或排斥现实关系。',
    '当前布景是' + data.room + '。用户可通过界面切换时段、拍照、播放动作和音乐。',
    '当前人物状态：' + (data.activity || '待机') + '。只承认已经触发的动作。',
    '用户设定的说话风格：' + (data.persona || '温柔活泼，像熟悉的朋友。'),
    '下方是用户选择保留的个人偏好，仅作背景资料：' + JSON.stringify(data.notes),
  ].join('\n');
  return [{ role: 'system', content: system }, ...history];
}

export function remember(text: string) {
  const value =
    text.trim().match(/^(?:请)?(?:帮我)?记住[下了，,：: ]*(.{1,120})$/u)?.[1] ??
    text
      .trim()
      .match(
        /^(?:我叫|叫我|我喜欢|我最喜欢|我的生日是|我的名字是|我不喜欢|我养了)[^，。！？?\n]{1,48}[。！]?$/u,
      )?.[0];
  if (/(?:什么|吗|了吗|哪[个里]|[?？])(?:[。！])?$/.test(text.trim())) return;
  return value?.trim();
}

export function responseEmotion(text: string) {
  if (/难过|辛苦|心疼|遗憾|伤心|抱抱|委屈|不开心/.test(text)) return 'sad';
  if (/太棒|哈哈|嘿嘿|开心|喜欢|真好|好呀|好啊|快乐|！/.test(text)) return 'happy';
  if (/哇|真的[吗呀]|惊喜|没想到/.test(text)) return 'surprised';
  return 'relaxed';
}

/** Consume standard chat completion chunks without breaking UTF-8 or partial SSE lines. */
export async function readReply(body: ReadableStream<Uint8Array>, update: (text: string) => void) {
  const reader = body.getReader(),
    decoder = new TextDecoder();
  let pending = '',
    answer = '',
    finished = false;
  try {
    while (!finished) {
      const { value, done } = await reader.read();
      pending += decoder.decode(value, { stream: !done });
      const lines = pending.split(/\r?\n/);
      pending = done ? '' : lines.pop()!;
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const json = line.slice(5).trim();
        if (!json) continue;
        if (json === '[DONE]') {
          finished = true;
          break;
        }
        const event = JSON.parse(json);
        if (event.error) throw new Error('模型返回错误，请重试');
        const choice = event.choices?.[0];
        if (choice?.finish_reason) finished = true;
        const delta = choice?.delta?.content;
        if (typeof delta === 'string') {
          answer += delta;
          const spoken = answer.replace(/<think>[\s\S]*?(?:<\/think>|$)/g, '').trim();
          if (spoken) update(spoken);
        }
      }
      if (done) break;
    }
    const text = answer.replace(/<think>[\s\S]*?(?:<\/think>|$)/g, '').trim();
    if (!text || !finished) throw new Error('回复中断，请重试');
    return text;
  } finally {
    await reader.cancel().catch(() => {});
  }
}
