#!/usr/bin/env node
// Open Agent World · 本地 sglang-omni 语音服务冒烟测试
//
// 依次检查：
//   1. TTS 非流式  POST {tts}/audio/speech      返回可解析的 WAV、时长与 RTF
//   2. TTS 流式    POST {tts}/audio/speech      stream=true，首字节延迟与总时长
//   3. ASR 转写    POST {asr}/audio/transcriptions  multipart 上传，校验 text（默认用第 1 步的音频回环）
//   4. VAD / 实时  GET  {realtime}/v1/realtime/capabilities  级联与 turn_detection 就绪声明
// 只依赖 Node.js >= 22 内置能力（fetch、FormData、Blob、WebCrypto 等），断网机器可直接运行。
//
// 用法：
//   node infra/sglang/smoke-speech.mjs --tts-url http://127.0.0.1:18092/v1 --asr-url http://127.0.0.1:18091/v1
// 选项见 --help。
import { readFile, writeFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import { tmpdir } from 'node:os';

const opts = {
  ttsUrl: process.env.OMNI_TTS_BASE_URL || 'http://127.0.0.1:18092/v1',
  asrUrl: process.env.OMNI_ASR_BASE_URL || 'http://127.0.0.1:18091/v1',
  realtimeUrl: process.env.OMNI_REALTIME_BASE_URL || '',
  ttsModel: process.env.OMNI_TTS_MODEL_NAME || '',
  asrModel: process.env.OMNI_ASR_MODEL_NAME || '',
  apiKey: process.env.OMNI_API_KEY || '',
  timeout: 120_000,
  text: '你好，我是星灯小屋的伙伴，今天也很高兴见到你。',
  voice: '',
  language: '',
  taskType: '',
  instructions: '',
  refAudio: '',
  refText: '',
  asrLanguage: '',
  audio: '',
  out: join(tmpdir(), 'omni-smoke-tts.wav'),
  skipStream: false,
  report: '',
};

const HELP = `Open Agent World · sglang-omni 语音冒烟测试

用法：node infra/sglang/smoke-speech.mjs [选项]
  --tts-url <url>         TTS 服务根地址（默认 OMNI_TTS_BASE_URL 或 http://127.0.0.1:18092/v1）
  --asr-url <url>         ASR 服务根地址（默认 OMNI_ASR_BASE_URL 或 http://127.0.0.1:18091/v1）
  --realtime-url <url>    cascade 服务根地址（默认 OMNI_REALTIME_BASE_URL；不填则跳过 VAD/实时检查）
  --tts-model <name>      TTS 模型名（默认 OMNI_TTS_MODEL_NAME；不填则取 /models 第一个）
  --asr-model <name>      ASR 模型名（默认 OMNI_ASR_MODEL_NAME；不填则取 /models 第一个）
  --api-key <key>         可选 Bearer 密钥（默认 OMNI_API_KEY）
  --timeout <ms>          单次请求超时（默认 120000）
  --text <str>            合成用的中文文本
  --voice <name>          TTS 音色（CustomVoice 等模型用）
  --language <lang>       TTS 语言（如 Chinese / auto）
  --task-type <type>      Qwen3-TTS 的 Base / CustomVoice / VoiceDesign
  --instructions <str>    Qwen3-TTS VoiceDesign 的音色描述
  --ref-audio <value>     Qwen3-TTS Base 参考音频（服务端本地路径或 data URL）
  --ref-text <text>       参考音频对应文本
  --asr-language <lang>   ASR 语言提示（如 zh / Chinese；不填由服务检测）
  --audio <path>          ASR 测试用本地 WAV；默认使用 TTS 输出的音频做回环
  --out <path>            保存 TTS 音频（默认系统临时目录 omni-smoke-tts.wav）
  --skip-stream           跳过 TTS 流式测试
  --report <path>         把逐项结果写成 JSON
  -h, --help              显示帮助`;

function fail(message) {
  console.error('smoke-speech: ' + message);
  process.exit(2);
}

for (let i = 2; i < process.argv.length; i++) {
  const arg = process.argv[i];
  const value = () => {
    const v = process.argv[++i];
    if (v === undefined) fail(`${arg} 缺少参数值`);
    return v;
  };
  const positiveInt = () => {
    const n = Number(value());
    if (!Number.isInteger(n) || n <= 0) fail(`${arg} 需要正整数`);
    return n;
  };
  switch (arg) {
    case '--tts-url': opts.ttsUrl = value(); break;
    case '--asr-url': opts.asrUrl = value(); break;
    case '--realtime-url': opts.realtimeUrl = value(); break;
    case '--tts-model': opts.ttsModel = value(); break;
    case '--asr-model': opts.asrModel = value(); break;
    case '--api-key': opts.apiKey = value(); break;
    case '--timeout': opts.timeout = positiveInt(); break;
    case '--text': opts.text = value(); break;
    case '--voice': opts.voice = value(); break;
    case '--language': opts.language = value(); break;
    case '--task-type': opts.taskType = value(); break;
    case '--instructions': opts.instructions = value(); break;
    case '--ref-audio': opts.refAudio = value(); break;
    case '--ref-text': opts.refText = value(); break;
    case '--asr-language': opts.asrLanguage = value(); break;
    case '--audio': opts.audio = value(); break;
    case '--out': opts.out = value(); break;
    case '--skip-stream': opts.skipStream = true; break;
    case '--report': opts.report = value(); break;
    case '-h':
    case '--help':
      console.log(HELP);
      process.exit(0);
    default:
      fail(`未知参数 ${arg}（--help 查看用法）`);
  }
}

const ttsBase = opts.ttsUrl.replace(/\/+$/, '');
const asrBase = opts.asrUrl.replace(/\/+$/, '');
const results = [];

function authHeaders() {
  return opts.apiKey ? { Authorization: 'Bearer ' + opts.apiKey } : {};
}

function describeError(error) {
  if (error?.name === 'TimeoutError' || error?.name === 'AbortError')
    return `请求超时（${opts.timeout} ms）`;
  if (error?.cause?.code === 'ECONNREFUSED')
    return `无法连接服务（连接被拒绝，服务是否已启动？）· ${error.message}`;
  if (error?.cause?.code) return `${error.message}（${error.cause.code}）`;
  return error?.message || String(error);
}

async function fetchJson(url, init = {}) {
  const res = await fetch(url, {
    ...init,
    redirect: 'error',
    signal: AbortSignal.timeout(opts.timeout),
    headers: { ...authHeaders(), ...(init.headers || {}) },
  });
  if (!res.ok) {
    const text = (await res.text().catch(() => '')).slice(0, 400).replace(/\s+/g, ' ');
    throw new Error(`HTTP ${res.status} ${res.statusText}${text ? ' · ' + text : ''}`);
  }
  return res;
}

async function listModels(base) {
  const res = await fetchJson(base + '/models');
  const body = await res.json();
  const raw = Array.isArray(body?.data)
    ? body.data
    : Array.isArray(body?.models)
      ? body.models
      : [];
  return raw.map((m) => (typeof m === 'string' ? m : (m?.id ?? m?.name))).filter(Boolean);
}

// 解析 RIFF/WAVE 头。流式 WAV 的 data 长度可能为 0 或 0xFFFFFFFF，按实际字节数计算。
function parseWav(buf) {
  if (buf.length < 12 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE')
    throw new Error('不是 RIFF/WAVE 数据（前 12 字节：' + buf.subarray(0, 12).toString('hex') + '）');
  let offset = 12;
  let fmt = null;
  let dataOffset = -1;
  let declaredSize = 0;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === 'fmt ' && body + 16 <= buf.length) {
      fmt = {
        audioFormat: buf.readUInt16LE(body),
        channels: buf.readUInt16LE(body + 2),
        sampleRate: buf.readUInt32LE(body + 4),
        byteRate: buf.readUInt32LE(body + 8),
        blockAlign: buf.readUInt16LE(body + 12),
        bits: buf.readUInt16LE(body + 14),
      };
    } else if (id === 'data') {
      dataOffset = body;
      declaredSize = size;
      break;
    }
    if (size > buf.length) break;
    offset = body + size + (size % 2);
  }
  if (!fmt) throw new Error('WAV 缺少 fmt 块');
  if (dataOffset < 0) throw new Error('WAV 缺少 data 块');
  if (!fmt.channels || !fmt.sampleRate || !fmt.byteRate) throw new Error('WAV fmt 字段无效');
  const dataSize =
    declaredSize === 0 || declaredSize === 0xffffffff
      ? buf.length - dataOffset
      : Math.min(declaredSize, buf.length - dataOffset);
  const durationSec = dataSize / fmt.byteRate;
  return { ...fmt, dataOffset, dataSize, durationSec };
}

function formatWav(wav) {
  return (
    `${wav.sampleRate} Hz · ${wav.channels} 声道 · ${wav.bits} bit · ` +
    `${wav.durationSec.toFixed(2)} s`
  );
}

function ttsBody(extra = {}) {
  const body = { model: opts.ttsModel, input: opts.text, response_format: 'wav', ...extra };
  if (opts.voice) body.voice = opts.voice;
  if (opts.language) body.language = opts.language;
  if (opts.taskType) body.task_type = opts.taskType;
  if (opts.instructions) body.instructions = opts.instructions;
  if (opts.refAudio) body.ref_audio = opts.refAudio;
  if (opts.refText) body.ref_text = opts.refText;
  return body;
}

let ttsAudio = null;
let ttsAudioSource = '';

// ---- 测试 1：TTS 非流式 ----
async function testTtsBatch() {
  if (!opts.ttsModel) {
    const models = await listModels(ttsBase);
    if (!models.length) throw new Error('TTS /models 没有返回任何模型');
    opts.ttsModel = models[0];
  }
  const started = performance.now();
  const res = await fetchJson(ttsBase + '/audio/speech', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(ttsBody()),
  });
  const buffer = Buffer.from(await res.arrayBuffer());
  const ms = Math.round(performance.now() - started);
  const wav = parseWav(buffer);
  if (wav.durationSec < 0.05) throw new Error(`生成音频过短：${wav.durationSec.toFixed(3)} s`);
  await writeFile(opts.out, buffer);
  ttsAudio = buffer;
  ttsAudioSource = 'TTS 输出';
  const rtf = ms / 1000 / wav.durationSec;
  return {
    detail:
      `${formatWav(wav)} · ${ms} ms · RTF ${rtf.toFixed(2)} · ${(buffer.length / 1024).toFixed(1)} KB` +
      ` · 已保存 ${opts.out} · model=${opts.ttsModel}`,
    extra: {
      ttsModel: opts.ttsModel,
      sampleRate: wav.sampleRate,
      channels: wav.channels,
      bits: wav.bits,
      durationSec: Number(wav.durationSec.toFixed(3)),
      totalMs: ms,
      rtf: Number(rtf.toFixed(3)),
      bytes: buffer.length,
      savedTo: opts.out,
    },
  };
}

// ---- 测试 2：TTS 流式 ----
async function testTtsStream() {
  const started = performance.now();
  const res = await fetchJson(ttsBase + '/audio/speech', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(ttsBody({ stream: true })),
  });
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  let firstByteMs = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    if (!value?.length) continue;
    if (firstByteMs === null) firstByteMs = Math.round(performance.now() - started);
    chunks.push(Buffer.from(value));
    total += value.length;
  }
  const ms = Math.round(performance.now() - started);
  if (!total) throw new Error('流式响应为空');
  const buffer = Buffer.concat(chunks);
  const wav = parseWav(buffer);
  if (wav.durationSec < 0.05) throw new Error(`流式音频过短：${wav.durationSec.toFixed(3)} s`);
  const rtf = ms / 1000 / wav.durationSec;
  const note =
    firstByteMs !== null && firstByteMs > ms * 0.9
      ? ' · 注意：服务似乎未分块流式返回（首字节接近总时长），请确认是否支持 stream=true'
      : '';
  return {
    detail:
      `首字节 ${firstByteMs} ms · 总计 ${ms} ms · ${formatWav(wav)} · RTF ${rtf.toFixed(2)}` +
      ` · ${(buffer.length / 1024).toFixed(1)} KB · model=${opts.ttsModel}${note}`,
    extra: {
      firstByteMs,
      totalMs: ms,
      sampleRate: wav.sampleRate,
      channels: wav.channels,
      bits: wav.bits,
      durationSec: Number(wav.durationSec.toFixed(3)),
      rtf: Number(rtf.toFixed(3)),
      bytes: buffer.length,
    },
  };
}

function normalizeText(text) {
  return text.replace(/[\s，。！？、；：,.!?;:"'“”‘’（）()[\]]/g, '').toLowerCase();
}

// 粗粒度回环检查：参考文本的字符有多少出现在转写结果中（只提示，不单独判失败）
function coverage(reference, transcript) {
  const a = [...normalizeText(reference)];
  const pool = new Map();
  for (const ch of normalizeText(transcript)) pool.set(ch, (pool.get(ch) ?? 0) + 1);
  if (!a.length) return 0;
  let hit = 0;
  for (const ch of a) {
    const n = pool.get(ch) ?? 0;
    if (n > 0) {
      hit++;
      pool.set(ch, n - 1);
    }
  }
  return hit / a.length;
}

// ---- 测试 3：ASR 转写 ----
async function testAsr() {
  let audio;
  let source;
  let reference = '';
  let audioDuration = 0;
  if (opts.audio) {
    audio = await readFile(opts.audio);
    source = opts.audio;
    audioDuration = parseWav(audio).durationSec;
  } else if (ttsAudio) {
    audio = ttsAudio;
    source = ttsAudioSource;
    reference = opts.text;
    audioDuration = parseWav(audio).durationSec;
  } else {
    throw new Error('没有可转写的音频：TTS 未产出音频，且未提供 --audio');
  }
  if (!opts.asrModel) {
    const models = await listModels(asrBase);
    if (!models.length) throw new Error('ASR /models 没有返回任何模型');
    opts.asrModel = models[0];
  }
  const form = new FormData();
  const filename =
    extname(source) === '.wav' || !opts.audio ? 'smoke.wav' : basename(source);
  form.set('file', new Blob([audio], { type: 'audio/wav' }), filename);
  form.set('model', opts.asrModel);
  form.set('response_format', 'json');
  if (opts.asrLanguage) form.set('language', opts.asrLanguage);
  const started = performance.now();
  const res = await fetchJson(asrBase + '/audio/transcriptions', {
    method: 'POST',
    body: form,
  });
  const ms = Math.round(performance.now() - started);
  const body = await res.json().catch(() => null);
  const text = typeof body?.text === 'string' ? body.text.trim() : '';
  if (!text)
    throw new Error(
      `响应缺少非空 text 字段：${JSON.stringify(body).slice(0, 200)}（检查模型是否支持转写与 response_format）`,
    );
  const rtf = audioDuration ? ms / 1000 / audioDuration : null;
  let cov = null;
  let note = '';
  if (reference) {
    cov = coverage(reference, text);
    note = ` · 回环覆盖率 ${(cov * 100).toFixed(0)}%${cov < 0.5 ? '（偏低，请人工确认转写质量）' : ''}`;
  }
  return {
    detail:
      `${ms} ms${rtf ? ` · RTF ${rtf.toFixed(2)}` : ''} · 音频 ${source}（${audioDuration.toFixed(2)} s）` +
      ` · model=${opts.asrModel} · 转写 ${JSON.stringify(text.slice(0, 80))}${note}`,
    extra: {
      asrModel: opts.asrModel,
      totalMs: ms,
      audioDurationSec: Number(audioDuration.toFixed(3)),
      rtf: rtf === null ? null : Number(rtf.toFixed(3)),
      transcript: text,
      audioSource: source,
      roundTripCoverage: cov === null ? null : Number(cov.toFixed(3)),
    },
  };
}

// ---- 测试 4：VAD / 实时能力 ----
async function testRealtime() {
  let base = opts.realtimeUrl.replace(/\/+$/, '');
  let url;
  if (base.endsWith('/v1/realtime')) url = base + '/capabilities';
  else if (base.endsWith('/v1')) url = base + '/realtime/capabilities';
  else url = base + '/v1/realtime/capabilities';
  const res = await fetchJson(url);
  const body = await res.json().catch(() => null);
  if (!body || typeof body !== 'object')
    throw new Error('capabilities 没有返回 JSON：' + JSON.stringify(body).slice(0, 120));
  const interaction = body.interaction ?? body.mode ?? '';
  const serialized = JSON.stringify(body).toLowerCase();
  const mentionsTurn =
    serialized.includes('vad') ||
    serialized.includes('turn') ||
    serialized.includes('transcri');
  return {
    detail:
      `GET ${new URL(url).pathname} 200 · interaction=${interaction || '未声明'}` +
      ` · ${mentionsTurn ? '能力声明包含 VAD/轮次/转写信息' : '未见 VAD/轮次字段（按镜像内实际协议核对）'}` +
      ' · 注：仅确认实时级联就绪，真实轮次音频需真机按 1/4 协议文档验证',
    extra: { url, interaction, capabilities: body },
  };
}

// ---- 执行 ----
async function run(name, fn) {
  process.stdout.write(`· ${name} ... `);
  const started = performance.now();
  try {
    const r = await fn();
    const ms = Math.round(performance.now() - started);
    console.log(`PASS  (${ms} ms)`);
    console.log(`    ${r.detail}`);
    results.push({ name, status: 'pass', ms, detail: r.detail, ...(r.extra ?? {}) });
    return true;
  } catch (error) {
    const ms = Math.round(performance.now() - started);
    console.log(`FAIL  (${ms} ms)`);
    console.log(`    ${describeError(error)}`);
    results.push({ name, status: 'fail', ms, error: describeError(error) });
    return false;
  }
}

function skip(name, reason) {
  console.log(`- ${name}  SKIP  ${reason}`);
  results.push({ name, status: 'skip', detail: reason });
}

async function loadCustomAudio() {
  if (!opts.audio) return;
  try {
    ttsAudio = await readFile(opts.audio);
    parseWav(ttsAudio);
    ttsAudioSource = opts.audio;
  } catch (error) {
    fail(`--audio 读取或解析失败：${describeError(error)}`);
  }
}

console.log('sglang-omni 语音冒烟测试');
console.log(`  TTS ${ttsBase} · ASR ${asrBase}` + (opts.realtimeUrl ? ` · realtime ${opts.realtimeUrl}` : ''));

await loadCustomAudio();

const ttsOk = await run('TTS 非流式', testTtsBatch);
if (opts.skipStream) skip('TTS 流式', '--skip-stream');
else if (ttsOk) await run('TTS 流式', testTtsStream);
else skip('TTS 流式', 'TTS 非流式失败，未继续');

if (ttsAudio || opts.audio) await run('ASR 转写', testAsr);
else skip('ASR 转写', '没有可用音频（TTS 失败且未提供 --audio）');

if (opts.realtimeUrl) await run('VAD / 实时能力', testRealtime);
else skip('VAD / 实时能力', '未提供 --realtime-url');

const failed = results.filter((r) => r.status === 'fail').length;
const passed = results.filter((r) => r.status === 'pass').length;
const skipped = results.filter((r) => r.status === 'skip').length;
console.log(`\n结果：${passed} 通过 / ${failed} 失败 / ${skipped} 跳过`);

if (opts.report) {
  const report = {
    ttsUrl: ttsBase,
    asrUrl: asrBase,
    realtimeUrl: opts.realtimeUrl || null,
    models: { tts: opts.ttsModel || null, asr: opts.asrModel || null },
    finishedAt: new Date().toISOString(),
    passed,
    failed,
    skipped,
    results,
  };
  await writeFile(opts.report, JSON.stringify(report, null, 2) + '\n');
  console.log(`已写入报告：${opts.report}`);
}
process.exitCode = failed ? 1 : 0;
