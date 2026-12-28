import { runAgentLoop } from '@earendil-works/pi-agent-core';
import { stream } from '@earendil-works/pi-ai/api/openai-completions';
import { Type } from 'typebox';

import { actualDay, chooseActivity } from './intent.mjs';

const text = (description, maxLength = 66) => Type.String({ description, minLength: 1, maxLength });
const yaw = Type.Number({
  minimum: -180,
  maximum: 180,
  description: '面向角度，0朝+Z，90朝+X，-90朝-X，180朝-Z',
});
const choice = (keys) => Type.Union(keys.map((value) => Type.Literal(value)));

// Let Pi validate and dispatch one tool. The browser must finish the actual movement
// and supply a new eye view before there can be another decision.
export async function decide(
  {
    baseUrl,
    apiKey,
    id,
    systemPrompt,
    state,
    jpeg,
    end,
    doors,
    gestures,
    furniture,
    places,
    shots,
    walkBounds,
    recent = [],
  },
  signal,
) {
  const model = {
    api: 'openai-completions',
    provider: 'house-local',
    id,
    name: id,
    baseUrl,
    reasoning: false,
    input: ['text', 'image'],
    contextWindow: 16384,
    maxTokens: 1200,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    compat: {
      supportsDeveloperRole: false,
      supportsStore: false,
      supportsUsageInStreaming: false,
      maxTokensField: 'max_tokens',
    },
  };
  const local = id === 'qwen3-vl-4b' && baseUrl === 'http://127.0.0.1:18090/v1';
  if (local && end) {
    const context = JSON.parse(state);
    // Do not feed unfulfilled wishes, future plans or a map of unused
    // destinations back into the diary. Its only sources are real results.
    systemPrompt =
      '用简体中文写第一人称晚安日记。只按顺序写已经发生的事和感受，不能虚构。seen 描述此刻照片里的一个细节。';
    state = JSON.stringify({ 现在: context.现在, 今天的实际经历: actualDay(context) });
  }
  const plan =
    local && !end
      ? await chooseActivity({ baseUrl, id, state, jpeg, shots, recent }, signal)
      : undefined;
  if (plan) {
    if (plan.tool === 'take_photo') shots = [plan.variant];
    if (plan.tool === 'use_furniture') furniture = [plan.variant];
    state +=
      '\n本轮我已经选好了活动 ' +
      JSON.stringify(plan.goal) +
      '。只执行这一项，按地点表使用正确地点和视角。木桥看茶亭是180度，看别墅是0度。书房、卧室、客厅和阳台面朝窗外庭院均为180度，背朝窗户为0度。seen 根据现在眼前的画面填写。';
  }
  let action;
  function tool(name, description, fields) {
    return {
      name,
      label: description,
      description,
      parameters: Type.Object(
        {
          seen: text('第一人称写出眼前图片中一个具体细节，只写看得见的东西。'),
          note: text(
            end
              ? '用第一人称写一段今天的小日记，包括真实经历和心情。'
              : '第一人称说一句现在的心愿，像自然的自言自语。',
            end ? 240 : 66,
          ),
          ...fields,
        },
        { additionalProperties: false },
      ),
      async execute(_id, args) {
        action ??= { ...args, tool: name };
        return {
          content: [{ type: 'text', text: '已提交给小屋，等待实际反馈。' }],
          details: {},
          terminate: true,
        };
      },
    };
  }

  const tools = end
    ? [tool('diary', '回顾今天，写下最后一页日记。', {})]
    : [
        tool(
          'walk_to',
          '步行至任意可达的楼层及世界坐标，到达后朝向 yaw。可跨楼层，经过的门会自动打开。',
          {
            floor: Type.Integer({ minimum: 1, maximum: 2 }),
            x: Type.Number({ minimum: walkBounds.minX, maximum: walkBounds.maxX }),
            z: Type.Number({ minimum: walkBounds.minZ, maximum: walkBounds.maxZ }),
            yaw,
          },
        ),
        tool(
          'use_furniture',
          '走去客厅喝茶 tea、看电视 tv、坐沙发 sofa，去二楼书房玩电脑 computer 或坐到长凳上 bench。',
          { item: choice(furniture) },
        ),
        ...(shots.length
          ? [
              tool(
                'take_photo',
                '步行至 place，面向 yaw，拍一张人像 portrait 或眼前风景 landscape，存到本机相册。',
                {
                  place: choice(places),
                  shot: choice(shots),
                  yaw,
                },
              ),
            ]
          : []),
        tool('mirror', '步行去二楼主卧的梳妆台，面向圆镜看自己的倒影。下一张图才是镜中的你。', {}),
        tool('turn', '站起并原地转身，看看别的方向。', { yaw }),
        tool('gesture', '在原地做一个动作。', { gesture: choice(gestures) }),
        tool('door', '操作身边两米内的门。', { door: choice(doors), open: Type.Boolean() }),
        tool('stay', '留在原地，继续当前活动或安静地休息。', {}),
      ];
  const available = plan ? tools.filter((t) => t.name === plan.tool) : tools;
  let turns = 0;
  const messages = await runAgentLoop(
    [
      {
        role: 'user',
        timestamp: Date.now(),
        content: [
          { type: 'image', mimeType: 'image/jpeg', data: jpeg },
          { type: 'text', text: state },
        ],
      },
    ],
    { systemPrompt, tools: available, messages: [] },
    {
      model,
      apiKey,
      convertToLlm: (messages) => messages,
      // A single repair turn can read Pi's validation feedback. Never
      // request another decision after a command has been dispatched.
      shouldStopAfterTurn: () => Boolean(action) || ++turns >= 2,
      toolExecution: 'sequential',
    },
    () => {},
    signal,
    (model, context, options) =>
      stream(model, context, {
        ...options,
        apiKey,
        maxTokens: local ? (end ? 560 : 320) : 2400,
        ...(local ? { temperature: 0.47 } : {}),
        toolChoice: 'required',
        onPayload: (payload) => ({ ...payload, parallel_tool_calls: false }),
      }),
  );
  signal.throwIfAborted();
  const reply = messages.findLast((m) => m.role === 'assistant');
  if (!action && reply?.stopReason === 'error') throw new Error('Pi request failed');
  if (plan && action) {
    if (plan.seen) action.seen = plan.seen;
    if (plan.goal.trim()) action.note = plan.goal.trim();
  }
  return action;
}
