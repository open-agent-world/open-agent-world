/** Local, disposable UI rehearsal. Never enabled in a production build. */
export const isPreview = () =>
  process.env.NODE_ENV !== 'production' &&
  typeof window !== 'undefined' &&
  new URLSearchParams(window.location.search).get('preview') === 'companion';

export function temporaryStorage() {
  const values = new Map<string, string>();
  return {
    async getItem(key: string) {
      return values.get(key) ?? null;
    },
    async setItem(key: string, value: string) {
      values.set(key, value);
    },
    async removeItem(key: string) {
      values.delete(key);
    },
  };
}

export type ReplyScenario = 'normal' | 'slow' | 'fail' | 'long';

export function simulateReply(
  input: string,
  signal: AbortSignal,
  update: (text: string) => void,
  scenario: ReplyScenario = 'normal',
) {
  const text =
    scenario === 'long'
      ? '我今天在窗边看云，看到一朵像小船，一朵像兔子。风一吹，它们就挤到了一起。你猜后来怎么了？'.repeat(
          6,
        )
      : /累|难过|烦/.test(input)
        ? '辛苦啦。我们先歇一会儿吧，你想说的时候，我就在这里听。'
        : /开心|喜欢|很好/.test(input)
          ? '太好啦！看你这么开心，我也忍不住跟着笑了。'
          : '我在听呢。刚才窗外的云都变成了粉色，真想和你一起看看。';
  return new Promise<string>((resolve, reject) => {
    let timer: number;
    let cursor = 0;
    const abort = () => {
      window.clearTimeout(timer);
      reject(new DOMException('取消回复', 'AbortError'));
    };
    if (signal.aborted) return abort();
    signal.addEventListener('abort', abort, { once: true });
    function tick() {
      if (scenario === 'fail') {
        signal.removeEventListener('abort', abort);
        return reject(new Error('模拟连接中断，请重试'));
      }
      cursor += scenario === 'long' ? 9 : 2;
      update(text.slice(0, cursor));
      if (signal.aborted) return;
      if (cursor < text.length) timer = window.setTimeout(tick, 85);
      else {
        signal.removeEventListener('abort', abort);
        resolve(text);
      }
    }
    timer = window.setTimeout(tick, scenario === 'slow' ? 6500 : 820);
  });
}

export function simulateDictation(preview: (text: string) => void, done: (text: string) => void) {
  const first = window.setTimeout(() => preview('今天'), 450);
  const last = window.setTimeout(() => done('今天有点累，陪我聊聊吧。'), 1400);
  return () => {
    window.clearTimeout(first);
    window.clearTimeout(last);
  };
}
