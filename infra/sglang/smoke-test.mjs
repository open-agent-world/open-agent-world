#!/usr/bin/env node
// Open Agent World · 本地 SGLang 服务契约冒烟测试
//
// 按项目实际调用方式依次检查：
//   1. GET  /v1/models          模型列表与 served-model-name
//   2. POST /v1/chat/completions 流式文本对话（对应 api/companion）
//   3. POST /v1/chat/completions 流式工具调用 + 参数 JSON 校验（对应 api/house-agent / decide.mjs）
//   4. POST /v1/chat/completions 图像输入（“她的一天”每轮会附带截图）
// 只依赖 Node.js >= 22 内置能力（fetch、zlib），断网机器可直接运行。
//
// 用法：
//   node infra/sglang/smoke-test.mjs --base-url http://127.0.0.1:30000/v1 --model house-model
// 选项：
//   --base-url <url>   服务地址（默认 HOUSE_AGENT_BASE_URL 或 http://127.0.0.1:30000/v1）
//   --model <name>     模型名（默认 HOUSE_AGENT_MODEL；不填则取 /v1/models 的第一个）
//   --api-key <key>    Bearer 密钥（默认 HOUSE_AGENT_API_KEY / SGLANG_API_KEY / local）
//   --timeout <ms>     单次请求超时（默认 120000）
//   --max-tokens <n>   流式对话与工具调用的 max_tokens（默认 512）
//   --image <path>     图像测试用本地图片，默认内置一张 64×64 纯红 PNG
//   --skip-image       跳过图像输入测试
//   --report <path>    把逐项结果写成 JSON（可放 evals/model/）
//   -h, --help         显示帮助
import { readFile, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { deflateSync } from 'node:zlib';

const opts = {
  baseUrl:
    process.env.SGLANG_BASE_URL ||
    process.env.HOUSE_AGENT_BASE_URL ||
    'http://127.0.0.1:30000/v1',
  model: process.env.HOUSE_AGENT_MODEL || '',
  apiKey: process.env.SGLANG_API_KEY || process.env.HOUSE_AGENT_API_KEY || 'local',
  timeout: 120_000,
  maxTokens: 512,
  image: '',
  skipImage: false,
  report: '',
};

const HELP = `Open Agent World · SGLang 契约冒烟测试

用法：node infra/sglang/smoke-test.mjs [选项]
  --base-url <url>   服务地址（默认 HOUSE_AGENT_BASE_URL 或 http://127.0.0.1:30000/v1）
  --model <name>     模型名（默认 HOUSE_AGENT_MODEL；不填则取 /v1/models 的第一个）
  --api-key <key>    Bearer 密钥（默认 HOUSE_AGENT_API_KEY / SGLANG_API_KEY / local）
  --timeout <ms>     单次请求超时（默认 120000）
  --max-tokens <n>   流式对话与工具调用的 max_tokens（默认 512）
  --image <path>     图像测试用本地图片，默认内置一张 64×64 纯红 PNG
  --skip-image       跳过图像输入测试
  --report <path>    把逐项结果写成 JSON
  -h, --help         显示帮助`;

function fail(message) {
  console.error('smoke-test: ' + message);
  process.exit(2);
}

for (let i = 0; i < process.argv.length - 2; i++) {
  const arg = process.argv[i + 2];
  const value = () => {
    const v = process.argv[i + 3];
    if (v === undefined) fail(`${arg} 缺少参数值`);
    i++;
    return v;
  };
  const positiveInt = (name) => {
    const n = Number(value());
    if (!Number.isInteger(n) || n <= 0) fail(`${name} 需要正整数`);
    return n;
  };
  if (arg === '--base-url') opts.baseUrl = value();
  else if (arg === '--model') opts.model = value();
  else if (arg === '--api-key') opts.apiKey = value();
  else if (arg === '--timeout') opts.timeout = positiveInt(arg);
  else if (arg === '--max-tokens') opts.maxTokens = positiveInt(arg);
  else if (arg === '--image') opts.image = value();
  else if (arg === '--skip-image') opts.skipImage = true;
  else if (arg === '--report') opts.report = value();
  else if (arg === '-h' || arg === '--help') {
    console.log(HELP);
    process.exit(0);
  } else fail(`未知参数 ${arg}（--help 查看用法）`);
}

const base = opts.baseUrl.replace(/\/+$/, '');
const results = [];

function authHeaders(extra = {}) {
  return {
    ...(opts.apiKey ? { Authorization: 'Bearer ' + opts.apiKey } : {}),
    ...extra,
  };
}

function describeError(error) {
  if (error?.name === 'TimeoutError' || error?.name === 'AbortError')
    return `请求超时（${opts.timeout} ms）`;
  const cause = error?.cause;
  if (cause?.code === 'ECONNREFUSED')
    return `无法连接 ${base}（连接被拒绝，服务是否已启动？）`;
  if (cause?.code) return `${error.message}（${cause.code}）`;
  return error?.message || String(error);
}

async function request(path, init = {}) {
  const res = await fetch(base + path, {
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

// 兼容字符串和分段数组两种 content 形式
function textOf(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content))
    return content
      .map((part) =>
        typeof part === 'string' ? part : typeof part?.text === 'string' ? part.text : '',
      )
      .join('');
  return '';
}

async function streamChat(body) {
  const res = await request('/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...body, stream: true }),
  });
  const started = performance.now();
  let firstTokenAt = null;
  let content = '';
  let reasoning = '';
  let finishReason = null;
  let usage = null;
  let sawDone = false;
  let events = 0;
  const toolCalls = [];

  const handleData = (payload) => {
    if (!payload) return;
    if (payload === '[DONE]') {
      sawDone = true;
      return;
    }
    let data;
    try {
      data = JSON.parse(payload);
    } catch {
      throw new Error('无法解析 SSE 数据：' + payload.slice(0, 120));
    }
    if (data.error)
      throw new Error('流式响应返回错误：' + JSON.stringify(data.error).slice(0, 300));
    if (data.usage) usage = data.usage;
    for (const choice of data.choices ?? []) {
      const delta = choice.delta ?? {};
      const piece = textOf(delta.content);
      const thought = textOf(
        delta.reasoning_content ?? delta.reasoning ?? delta.reasoning_text,
      );
      if (piece) {
        content += piece;
        firstTokenAt ??= performance.now();
      }
      if (thought) {
        reasoning += thought;
        firstTokenAt ??= performance.now();
      }
      for (const tc of delta.tool_calls ?? []) {
        const index = tc.index ?? 0;
        const entry = (toolCalls[index] ??= { id: '', name: '', arguments: '' });
        if (tc.id) entry.id = tc.id;
        const fn = tc.function ?? {};
        if (typeof fn.name === 'string') entry.name += fn.name;
        if (typeof fn.arguments === 'string') entry.arguments += fn.arguments;
        else if (fn.arguments && typeof fn.arguments === 'object')
          entry.arguments += JSON.stringify(fn.arguments);
        firstTokenAt ??= performance.now();
      }
      if (choice.finish_reason) finishReason = choice.finish_reason;
      if (piece || thought || (delta.tool_calls?.length ?? 0) > 0) events++;
    }
  };

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl;
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl).replace(/\r$/, '');
      buffer = buffer.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      handleData(line.slice(5).trim());
    }
  }
  const tail = (buffer + decoder.decode()).trim();
  if (tail.startsWith('data:')) handleData(tail.slice(5).trim());

  const elapsed = performance.now() - started;
  if (events === 0)
    throw new Error(
      `流式响应没有收到任何内容（finish_reason=${finishReason ?? '无'}，是否返回了非流式 JSON？）`,
    );
  return {
    content,
    reasoning,
    toolCalls: toolCalls.filter(Boolean),
    finishReason,
    usage,
    sawDone,
    firstTokenMs: firstTokenAt === null ? null : Math.round(firstTokenAt - started),
    totalMs: Math.round(elapsed),
  };
}

// ---- 测试 1：模型列表 ----
async function testModels() {
  const res = await request('/models');
  const body = await res.json();
  const raw = Array.isArray(body?.data)
    ? body.data
    : Array.isArray(body?.models)
      ? body.models
      : [];
  const list = raw
    .map((m) => (typeof m === 'string' ? m : (m?.id ?? m?.name)))
    .filter(Boolean);
  if (!list.length) throw new Error('/v1/models 没有返回任何模型');
  if (!opts.model) opts.model = list[0];
  if (!list.includes(opts.model))
    throw new Error(
      `模型 "${opts.model}" 不在服务列表中：${list.join(', ')}（检查 --served-model-name 与 .env.local）`,
    );
  return { detail: `模型 ${opts.model} 可用（服务共提供 ${list.length} 个：${list.join(', ')}）` };
}

// ---- 测试 2：流式文本对话 ----
async function testStream() {
  const r = await streamChat({
    model: opts.model,
    messages: [
      { role: 'system', content: '你是星灯小屋里的伙伴，用简体中文回答，简短自然。' },
      { role: 'user', content: '用一句话介绍你自己。' },
    ],
    temperature: 0.3,
    max_tokens: Math.min(opts.maxTokens, 256),
  });
  const reply = r.content.trim();
  if (!reply)
    throw new Error(
      `没有收到 content（finish_reason=${r.finishReason ?? '无'}，reasoning ${r.reasoning.length} 字符；` +
        '若为推理模型，请检查 --reasoning-parser 或增大 --max-tokens）',
    );
  return {
    detail:
      `${r.firstTokenMs ?? '?'} ms 首 token · ${r.totalMs} ms 完成 · finish_reason=${r.finishReason ?? '无'}` +
      ` · 回复 ${JSON.stringify(reply.slice(0, 40))}` +
      (r.reasoning ? ` · reasoning ${r.reasoning.length} 字符` : '') +
      (r.sawDone ? '' : ' · 未见 [DONE]'),
    extra: {
      firstTokenMs: r.firstTokenMs,
      totalMs: r.totalMs,
      finishReason: r.finishReason,
      usage: r.usage,
    },
  };
}

// ---- 测试 3：流式工具调用（对齐 decide.mjs 的请求形状） ----
const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'use_furniture',
      description: '走去使用客厅或书房的家具。',
      parameters: {
        type: 'object',
        properties: {
          seen: { type: 'string', minLength: 1, maxLength: 66 },
          note: { type: 'string', minLength: 1, maxLength: 66 },
          item: { type: 'string', enum: ['tea', 'computer', 'tv', 'sofa', 'bench'] },
        },
        required: ['seen', 'note', 'item'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'stay',
      description: '留在原地，继续当前活动或安静地休息。',
      parameters: {
        type: 'object',
        properties: {
          seen: { type: 'string', minLength: 1, maxLength: 66 },
          note: { type: 'string', minLength: 1, maxLength: 66 },
        },
        required: ['seen', 'note'],
        additionalProperties: false,
      },
    },
  },
];

// 只覆盖 decide.mjs 工具参数会用到的 JSON Schema 子集
function validateSchema(schema, value, path = '$') {
  const typeOk =
    schema.type === 'object'
      ? value !== null && typeof value === 'object' && !Array.isArray(value)
      : schema.type === 'array'
        ? Array.isArray(value)
        : schema.type === 'integer'
          ? Number.isInteger(value)
          : schema.type === 'number'
            ? typeof value === 'number' && Number.isFinite(value)
            : schema.type
              ? typeof value === schema.type
              : true;
  if (!typeOk) throw new Error(`${path} 应为 ${schema.type}`);
  if (schema.enum && !schema.enum.includes(value))
    throw new Error(`${path} 的值 ${JSON.stringify(value)} 不在枚举 ${JSON.stringify(schema.enum)} 中`);
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength)
      throw new Error(`${path} 长度不足 ${schema.minLength}`);
    if (schema.maxLength !== undefined && value.length > schema.maxLength)
      throw new Error(`${path} 长度超过 ${schema.maxLength}`);
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum)
      throw new Error(`${path} 小于最小值 ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum)
      throw new Error(`${path} 大于最大值 ${schema.maximum}`);
  }
  if (schema.type === 'object' && value !== null && typeof value === 'object') {
    for (const key of schema.required ?? [])
      if (!(key in value)) throw new Error(`${path} 缺少必填字段 ${key}`);
    for (const [key, v] of Object.entries(value)) {
      if (schema.properties?.[key])
        validateSchema(schema.properties[key], v, `${path}.${key}`);
      else if (schema.additionalProperties === false)
        throw new Error(`${path} 出现未声明字段 ${key}`);
    }
  }
}

async function testTools() {
  const r = await streamChat({
    model: opts.model,
    messages: [
      {
        role: 'system',
        content:
          '你在日式别墅里自主生活。只通过工具提交一个动作。' +
          'seen 用第一人称一句短句写眼前真实可见的东西，note 写一句现在的心愿。',
      },
      {
        role: 'user',
        content: JSON.stringify({
          现在: '在客厅',
          时间: '下午',
          想做: '去书房玩电脑',
          要求: '从工具中选一项提交给小屋，不要输出别的动作。',
        }),
      },
    ],
    tools: TOOLS,
    tool_choice: 'required',
    parallel_tool_calls: false,
    temperature: 0.2,
    max_tokens: opts.maxTokens,
  });

  const calls = r.toolCalls;
  if (!calls.length)
    throw new Error(
      `没有返回 tool_calls（finish_reason=${r.finishReason ?? '无'}；` +
        `检查 --tool-call-parser 与模型 chat template 是否匹配` +
        (r.content.trim() ? `；content=${JSON.stringify(r.content.trim().slice(0, 120))}` : '') +
        (r.reasoning ? `；reasoning ${r.reasoning.length} 字符` : '') +
        '）',
    );
  if (calls.length > 1)
    throw new Error(`请求了 parallel_tool_calls=false，却返回了 ${calls.length} 个工具调用`);
  const call = calls[0];
  const tool = TOOLS.find((t) => t.function.name === call.name);
  if (!tool)
    throw new Error(
      `返回了未知工具名 ${JSON.stringify(call.name)}（允许：${TOOLS.map((t) => t.function.name).join(', ')}）`,
    );
  if (!call.arguments.trim()) throw new Error('工具参数为空');
  let parsed;
  try {
    parsed = JSON.parse(call.arguments);
  } catch {
    throw new Error(`工具参数不是合法 JSON：${call.arguments.slice(0, 200)}`);
  }
  try {
    validateSchema(tool.function.parameters, parsed);
  } catch (error) {
    throw new Error(`工具参数不符合 schema：${error.message}（原始参数：${call.arguments.slice(0, 200)}）`);
  }
  const choice =
    call.name === 'use_furniture' && parsed.item !== 'computer'
      ? ` · 注意：期望选择电脑，实际 item=${parsed.item}（不计失败，请人工确认）`
      : '';
  return {
    detail:
      `${r.firstTokenMs ?? '?'} ms 首 token · ${r.totalMs} ms 完成 · ` +
      `${call.name}(${JSON.stringify(parsed)})${choice}`,
    extra: {
      firstTokenMs: r.firstTokenMs,
      totalMs: r.totalMs,
      finishReason: r.finishReason,
      toolCall: call,
      args: parsed,
    },
  };
}

// ---- 测试 4：图像输入 ----
function makeRedPng(width = 64, height = 64, [red, green, blue] = [220, 32, 32]) {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (const byte of buf) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length, 0);
    const typed = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(typed), 0);
    return Buffer.concat([length, typed, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // 位深
  ihdr[9] = 2; // RGB
  ihdr[10] = 0; // deflate
  ihdr[11] = 0; // 标准滤波
  ihdr[12] = 0; // 不隔行
  const row = Buffer.alloc(1 + width * 3); // 首字节 0 为滤波类型
  for (let x = 0; x < width; x++) {
    row[1 + x * 3] = red;
    row[2 + x * 3] = green;
    row[3 + x * 3] = blue;
  }
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function testImage() {
  let dataUrl;
  let source;
  if (opts.image) {
    const buf = await readFile(opts.image);
    const mime =
      extname(opts.image).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg';
    dataUrl = `data:${mime};base64,${buf.toString('base64')}`;
    source = opts.image;
  } else {
    const png = makeRedPng();
    dataUrl = 'data:image/png;base64,' + png.toString('base64');
    source = '内置 64×64 纯红测试图';
  }
  const r = await streamChat({
    model: opts.model,
    messages: [
      { role: 'system', content: '你看着用户发来的图片，用简体中文简短回答。' },
      {
        role: 'user',
        content: [
          { type: 'image_url', image_url: { url: dataUrl } },
          { type: 'text', text: '图片的主要颜色是什么？只回答颜色。' },
        ],
      },
    ],
    temperature: 0,
    max_tokens: Math.min(opts.maxTokens, 256),
  });
  const reply = r.content.trim();
  if (!reply)
    throw new Error(
      `没有收到 content（finish_reason=${r.finishReason ?? '无'}；` +
        '若模型不支持图像输入，“她的一天”需要改造为文本观察或改用 VLM）',
    );
  const recognized = /红|red|crimson|scarlet/i.test(reply);
  return {
    detail:
      `${r.totalMs} ms · 测试图 ${source} · 回复 ${JSON.stringify(reply.slice(0, 40))}` +
      ` · ${recognized ? '识别为红色' : '未明确说红色（模型可能不具备视觉能力或图片太小），请人工确认'}`,
    extra: {
      totalMs: r.totalMs,
      finishReason: r.finishReason,
      reply,
      recognizedRed: recognized,
    },
  };
}

// ---- 执行 ----
const skipRest = (reason) => {
  for (const name of ['流式对话', '工具调用', '图像输入']) {
    if (name === '图像输入' && opts.skipImage) continue;
    results.push({ name, status: 'skip', detail: reason });
    console.log(`- ${name}  SKIP  ${reason}`);
  }
};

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

console.log(`SGLang 冒烟测试 · ${base} · 模型 ${opts.model || '(取服务列表第一个)'}`);
const modelsOk = await run('GET /v1/models', testModels);
if (modelsOk) {
  const streamOk = await run('流式对话', testStream);
  if (streamOk) await run('工具调用', testTools);
  else results.push({ name: '工具调用', status: 'skip', detail: '流式对话失败，未继续' });
  if (opts.skipImage) {
    results.push({ name: '图像输入', status: 'skip', detail: '--skip-image' });
    console.log('- 图像输入  SKIP  --skip-image');
  } else if (streamOk) {
    await run('图像输入', testImage);
  } else {
    results.push({ name: '图像输入', status: 'skip', detail: '流式对话失败，未继续' });
  }
} else {
  skipRest('GET /v1/models 失败，未继续');
}

const failed = results.filter((r) => r.status === 'fail').length;
const passed = results.filter((r) => r.status === 'pass').length;
const skipped = results.filter((r) => r.status === 'skip').length;
console.log(`\n结果：${passed} 通过 / ${failed} 失败 / ${skipped} 跳过`);

if (opts.report) {
  const report = {
    baseUrl: base,
    model: opts.model || null,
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
