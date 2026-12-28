import assert from 'node:assert/strict';
import { test } from 'node:test';

import { actualDay, chooseActivity } from './intent.mjs';

test('a diary reads execution results, never a goal or an unfulfilled note', () => {
  assert.deepEqual(
    actualDay({
      今日心愿: '今天喝茶',
      经历: [
        ['07:00', '屏风', '想去喝茶', '步行', '到达木桥', '木桥'],
        ['09:00', '绿叶', '准备喝茶', '喝茶', '落座失败', '木桥'],
      ],
    }),
    [
      ['07:00', '到达木桥'],
      ['09:00', '落座失败'],
    ],
  );
});

test('permission and recent activities limit camera choices in the local schema', async (t) => {
  let labels;
  t.mock.method(globalThis, 'fetch', async (_, { body }) => {
    const payload = JSON.parse(body);
    labels = payload.response_format.json_schema.schema.properties.tool.enum;
    assert.ok(payload.messages[1].content[0].image_url.url.startsWith('data:image/jpeg;base64,'));
    return Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({ seen: '白色的障子门', tool: '休息', next: '坐一会儿' }),
          },
        },
      ],
    });
  });
  const args = {
    baseUrl: 'http://127.0.0.1:18090/v1',
    id: 'qwen3-vl-4b',
    jpeg: 'test',
    recent: [],
    state: JSON.stringify({ 经历: [] }),
    shots: ['landscape', 'portrait'],
  };
  assert.equal((await chooseActivity(args)).tool, 'stay');
  assert.ok(labels.includes('拍风景照') && labels.includes('拍人像照'));
  await chooseActivity({ ...args, shots: [] });
  assert.ok(!labels.some((label) => label.startsWith('拍')));
  await chooseActivity({ ...args, recent: ['take_photo', 'mirror'] });
  assert.ok(!labels.some((label) => label.startsWith('拍')));
});
