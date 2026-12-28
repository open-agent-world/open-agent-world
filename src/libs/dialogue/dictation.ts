interface SpeechInput {
  abort: () => void;
  addEventListener: (
    event: 'error',
    listener: (ev: { error: string }) => void,
    options: { once: boolean },
  ) => void;
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onend: (() => void) | null;
  onresult:
    ((ev: { results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }> }) => void) | null;
  start: () => void;
}
export function recognitionEngine() {
  const w = window as unknown as Record<string, new () => SpeechInput>;
  return w.SpeechRecognition || w.webkitSpeechRecognition;
}

/** A single listening turn. Only complete transcripts can be sent automatically. */
export function dictate(
  preview: (value: string) => void,
  done: (value: string) => void,
  fail: (message: string) => void,
) {
  const Engine = recognitionEngine();
  if (!Engine) {
    fail('当前浏览器不支持语音识别，可用 Chrome 或 Edge 试试');
    return;
  }
  let listening = true;
  let finalText = '';
  let rec: SpeechInput;
  try {
    rec = new Engine();
    rec.lang = 'zh-CN';
    rec.continuous = false;
    rec.interimResults = true;
    rec.onresult = (event) => {
      if (!listening) return;
      const parts = Array.from(event.results);
      finalText = parts
        .filter((p) => p.isFinal)
        .map((p) => p[0].transcript)
        .join('')
        .trim();
      preview(parts.map((p) => p[0].transcript).join(''));
    };
    rec.onend = () => {
      if (!listening) return;
      listening = false;
      if (finalText) done(finalText);
      else fail('没有听清，请再试一次');
    };
    rec.addEventListener(
      'error',
      (event) => {
        if (!listening) return;
        listening = false;
        fail(
          event.error === 'not-allowed'
            ? '请先允许使用麦克风'
            : event.error === 'no-speech'
              ? '没有听清，请再试一次'
              : '语音识别暂不可用，请用键盘输入',
        );
      },
      { once: true },
    );
    rec.start();
  } catch {
    listening = false;
    fail('麦克风未能启动');
    return;
  }
  return () => {
    if (!listening) return;
    listening = false;
    rec.abort();
  };
}
