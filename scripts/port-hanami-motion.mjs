/**
 * 把 Hanami 的 .vrma 素材整理成 Open Agent World 的动作索引。
 *
 * 素材来源：Undi95/Hanami 的 `vrma/`（Overte/Apache-2.0、Rocketbox/MIT、Quaternius/CC0）。
 * 只读素材的元数据（world.json、文件名与 glTF 时间轴）。
 *
 * 用法：node scripts/port-hanami-motion.mjs
 * 产物：public/vrma/index.json
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const VRMA_DIR = path.join(ROOT, 'public', 'vrma');
const OUT = path.join(VRMA_DIR, 'index.json');

/** 文件名前缀 → 分类。顺序敏感：先长后短。 */
const FACE_RULES = [
  { test: /^idle-talking/, family: 'idle', category: 'talking', loop: true, label: '待机·说话' },
  { test: /^idle/, family: 'idle', category: 'idle', loop: true, label: '待机' },
  { test: /^(happy|laugh)/, family: 'gesture', category: 'emotion', loop: false, label: '开心' },
  { test: /^angry/, family: 'gesture', category: 'emotion', loop: false, label: '生气' },
  { test: /^sad/, family: 'gesture', category: 'emotion', loop: false, label: '难过' },
  { test: /^relaxed/, family: 'gesture', category: 'emotion', loop: false, label: '放松' },
  { test: /^neutral/, family: 'gesture', category: 'emotion', loop: false, label: '中性' },
  { test: /^think/, family: 'gesture', category: 'emotion', loop: false, label: '思考' },
  { test: /^shrug/, family: 'gesture', category: 'emotion', loop: false, label: '耸肩' },
  { test: /^wave/, family: 'gesture', category: 'greeting', loop: false, label: '打招呼' },
  { test: /^raise-hand/, family: 'gesture', category: 'greeting', loop: false, label: '举手' },
  { test: /^point/, family: 'gesture', category: 'greeting', loop: false, label: '指' },
  { test: /^nod/, family: 'gesture', category: 'response', loop: false, label: '点头' },
  { test: /^shake/, family: 'gesture', category: 'response', loop: false, label: '摇头' },
  { test: /^clap/, family: 'gesture', category: 'response', loop: false, label: '拍手' },
  { test: /^listen/, family: 'gesture', category: 'response', loop: true, label: '倾听' },
  { test: /^afk/, family: 'gesture', category: 'response', loop: true, label: '走神' },
];

/** world.json 的 famille → 面板分类。 */
const WORLD_CATEGORY = {
  allure: 'locomotion',
  pivot: 'locomotion',
  repos: 'world-idle',
  transition: 'transition',
  posture: 'seated',
  geste: 'world-gesture',
  idle: 'world-idle',
};

const words = {
  afk: '',
  texting: '玩手机',
  clap: '鼓掌',
  hold: '保持',
  in: '开始',
  out: '结束',
  idle: '待机',
  alt1: '变体 1',
  alt2: '变体 2',
  enter: '进入',
  exit: '退出',
  jog: '慢跑',
  back: '后退',
  point: '指向',
  raise: '举手',
  hand: '',
  run: '跑步',
  sit: '坐姿',
  ack: '回应',
  cheer: '欢呼',
  disbelief: '难以置信',
  dismiss: '摆手',
  fidget: '小动作',
  lean: '侧靠',
  legs: '动动腿',
  look: '张望',
  lookfidget: '环顾四周',
  nod: '点头',
  sad: '难过',
  shake: '摇头',
  shift: '调整坐姿',
  shifting: '挪动',
  talking: '说话',
  turn: '转身',
  left: '向左',
  right: '向右',
  end: '结束',
  step: '迈步',
  fast: '快速',
  short: '小步',
  strafe: '侧移',
  walk: '走路',
  slow: '慢速',
  start: '起步',
  stop: '停步',
  small: '小步',
  jump: '跳跃',
  air: '腾空',
  land: '落地',
};

function humanize(id) {
  return id
    .replace(/^world-/, '')
    .replace('jump-start', 'jump-起跳')
    .replace('run-start', 'run-起跳')
    .split('-')
    .map((part) => words[part] ?? part)
    .filter(Boolean)
    .join(' · ');
}

function duration(filename) {
  const bytes = fs.readFileSync(filename);
  const json = JSON.parse(bytes.subarray(20, 20 + bytes.readUInt32LE(12)).toString());
  const times = json.animations[0].samplers.map((s) => json.accessors[s.input].max?.[0] ?? 0);
  return Number(Math.max(...times).toFixed(3)) || null;
}

function faceMeta(id) {
  for (const rule of FACE_RULES) {
    if (rule.test.test(id)) return rule;
  }
  return { family: 'gesture', category: 'emotion', loop: false, label: '' };
}

const worldJsonPath = path.join(VRMA_DIR, 'world.json');
const world = fs.existsSync(worldJsonPath)
  ? (JSON.parse(fs.readFileSync(worldJsonPath, 'utf8')).clips ?? {})
  : {};

const files = fs
  .readdirSync(VRMA_DIR, { recursive: true })
  .filter((f) => /\.vrma$/i.test(f))
  .map((f) => f.split(path.sep).join('/'))
  .sort();

const clips = files.map((file) => {
  const id = file.replace(/\.vrma$/i, '');
  if (id.includes('/')) {
    const name = path.basename(id);
    const jump = name.startsWith('world-jump-');
    const face = faceMeta(name.replace(/^cand-/, ''));
    return {
      id,
      file: '/vrma/' + file,
      domain: jump ? 'world' : 'face',
      family: jump ? 'jump' : face.family,
      category: 'extra',
      label: jump
        ? humanize(name)
        : name.includes('passe-complete')
          ? '举手 · 完整版'
          : (face.label || name) +
            (name.includes('fenetre') ? ' · 窗边' : '') +
            (name.match(/-(\d+)/)?.[1] ?? ''),
      loop: !jump && face.loop,
      durationS: duration(path.join(VRMA_DIR, file)),
    };
  }
  const meta = world[id];

  if (meta) {
    // 坐姿族：world-sit-* 里进入/离开算过渡，其余是坐着的姿态与反应
    let category = WORLD_CATEGORY[meta.famille] ?? 'world-gesture';
    if (id.startsWith('world-sit-')) {
      category = /-(enter|exit)$/.test(id) ? 'transition' : 'seated';
    }
    return {
      id,
      file: `/vrma/${file}`,
      domain: 'world',
      family: meta.famille,
      category,
      label: humanize(id),
      role: meta.role,
      loop: Boolean(meta.boucle),
      durationS: meta.dureeS,
      // 位移元数据：平移全部被剔成「原地」，速度以测量 rig 的髋高 1.0167 m 为基准
      speedMS: meta.deplacement?.vitesseMS ?? null,
      cycleM: meta.deplacement?.distanceParCycleM ?? null,
      lateralMS: meta.deplacement?.vitesseLateraleMS ?? null,
      hipsFraction: meta.hanchesFraction ?? null,
      chain: meta.enchaine ?? null,
      license: meta.source?.licence ?? null,
      credit: meta.source?.depot ?? meta.source?.pack ?? null,
    };
  }

  const face = faceMeta(id.replace(/^rb-/, ''));
  const isRocketbox = id.startsWith('rb-');

  return {
    id,
    file: `/vrma/${file}`,
    domain: 'face',
    family: face.family,
    category: face.category,
    label:
      (id === 'rb-laugh' ? '大笑' : face.label || humanize(id)) +
      (id.match(/-(\d+)$/)?.[1] ?? '') +
      (isRocketbox ? ' · R' : ''),
    role: null,
    loop: face.loop,
    durationS: duration(path.join(VRMA_DIR, file)),
    speedMS: null,
    cycleM: null,
    lateralMS: null,
    hipsFraction: null,
    chain: null,
    license: isRocketbox ? 'MIT' : 'Apache-2.0',
    credit: isRocketbox ? 'Microsoft Rocketbox' : 'overte-org/overte',
  };
});

const idle = path.join(ROOT, 'public', 'idle_loop.vrma');
if (fs.existsSync(idle)) {
  clips.push({
    id: 'idle_loop',
    file: '/idle_loop.vrma',
    domain: 'face',
    family: 'idle',
    category: 'extra',
    label: '经典待机',
    loop: true,
    durationS: duration(idle),
  });
}

const byCategory = {};
for (const clip of clips) {
  byCategory[clip.category] = (byCategory[clip.category] ?? 0) + 1;
}

const index = {
  version: 1,
  generatedAt: new Date().toISOString(),
  source: {
    repo: 'Undi95/Hanami',
    path: 'vrma/',
    note: '仅搬运动作素材与元数据；Hanami 的代码是 AGPL-3.0，未复制。',
    licenses: ['Apache-2.0 (Overte)', 'MIT (Microsoft Rocketbox)', 'CC0-1.0 (Quaternius)'],
  },
  counts: { total: clips.length, byCategory },
  clips,
};

fs.writeFileSync(OUT, `${JSON.stringify(index, null, 2)}\n`, 'utf8');
console.log(`写入 ${path.relative(ROOT, OUT)}：${clips.length} 个片段`);
for (const [category, count] of Object.entries(byCategory)) {
  console.log(`  ${category}: ${count}`);
}
