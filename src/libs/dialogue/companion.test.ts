import { describe, expect, it, vi } from 'vitest';

import type { Viewer } from '@/libs/vrmViewer/viewer';

import { requestedAction, startAction } from './actions';
import {
  type RequestData,
  buildMessages,
  readReply,
  remember,
  requestSchema,
  responseEmotion,
} from './companion';

function stream(text: string) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const byte of new TextEncoder().encode(text)) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  });
}
const chunk = (content: string) =>
  'data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\r\n\r\n';

describe('companion dialogue', () => {
  it('handles UTF-8 boundaries, CRLF, hidden reasoning and a final line without a newline', async () => {
    const update = vi.fn();
    const response = stream(
      ': keepalive\r\n' +
        chunk('<think>隐藏') +
        chunk('</think>晚安') +
        chunk('🌙') +
        'data: [DONE]',
    );
    expect(await readReply(response, update)).toBe('晚安🌙');
    expect(update.mock.calls).toEqual([['晚安'], ['晚安🌙']]);
  });
  it.each([chunk('只说到这'), 'data: [DONE]', 'data: {"error":"offline"}\n'])(
    'rejects incomplete or failed streams',
    async (text) => {
      await expect(readReply(stream(text), vi.fn())).rejects.toThrow();
    },
  );
  const data: RequestData = {
    name: '小星',
    notes: Array.from({ length: 16 }, (_, i) => '记忆' + i + '星'.repeat(90)),
    persona: '喜欢短句',
    room: '空舞台',
    lines: [{ role: 'user', text: '你好' }],
  };
  it('keeps all saved notes and bounds history from the newest message', () => {
    const long = { role: 'user' as const, text: '字'.repeat(1500) };
    const messages = buildMessages({ ...data, lines: [long, long, long, ...data.lines] });
    expect(messages).toHaveLength(4);
    expect(messages.at(-1)?.content).toBe('你好');
    expect(messages[0].content).toContain(data.notes.at(-1));
    expect(messages[0].content).toContain(data.persona);
  });
  it('requires a final user message and limits notes', () => {
    expect(requestSchema.safeParse(data).success).toBe(true);
    expect(requestSchema.safeParse({ ...data, notes: [...data.notes, '更多'] }).success).toBe(
      false,
    );
    expect(
      requestSchema.safeParse({ ...data, lines: [{ role: 'assistant', text: '我在' }] }).success,
    ).toBe(false);
  });
  it('identifies explicit preferences and skips questions', () => {
    expect(remember('请记住我喜欢草莓蛋糕。')).toBe('我喜欢草莓蛋糕。');
    expect(remember('我喜欢什么？')).toBeUndefined();
    expect(remember('我叫什么')).toBeUndefined();
    expect(remember('你还记得我喜欢哪款茶吗？')).toBeUndefined();
    expect(responseEmotion('今天辛苦了！')).toBe('sad');
  });
  it.each([
    ['请你挥挥手！', 'wave'],
    ['去窗边看看', 'window'],
    ['坐到沙发上吧。', 'seat'],
    ['你可以站起来吗？', 'stand'],
    ['回来吧', 'center'],
    ['坐在电脑前玩电脑', 'computer'],
    ['去玩一下电脑吧', 'computer'],
    ['坐在沙发上看电视', 'tv'],
    ['陪我看会儿电视', 'tv'],
    ['坐在茶几旁喝茶', 'tea'],
    ['去喝杯茶吧', 'tea'],
    ['不要喝茶', undefined],
    ['你喜欢玩电脑吗？', undefined],
    ['他说「看电视」', undefined],
    ['不要站起来', undefined],
    ['我喜欢坐在沙发上', undefined],
    ['他说「点点头」', undefined],
  ])('understands %s', (input, result) => {
    expect(requestedAction(input!)).toBe(result);
  });
  it('respects the movement lock and empty stage', () => {
    const nav = { movementLocked: true, interrupt: vi.fn() };
    const viewer = { navigator: nav } as unknown as Viewer;
    expect(startAction(viewer, 'window', true).error).toContain('解锁');
    expect(startAction(viewer, 'seat', false).error).toContain('小屋');
    for (const id of ['tv', 'computer', 'tea'] as const) {
      expect(startAction(viewer, id, false).error).toContain('小屋');
      expect(startAction(viewer, id, true).error).toContain('解锁');
    }
    expect(nav.interrupt).not.toHaveBeenCalled();
  });
});
