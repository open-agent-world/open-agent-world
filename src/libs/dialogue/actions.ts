import type { Viewer } from '@/libs/vrmViewer/viewer';

export const gestures = {
  wave: ['挥挥手', 'rb-wave', '嗨，这边！', 'happy'],
  laugh: ['一起笑', 'rb-laugh', '好啦好啦，笑得我脸都酸了。', 'happy'],
  nod: ['点点头', 'nod-2', '嗯，我在听呢。', 'relaxed'],
  think: ['认真想想', 'rb-think', '让我想一想……', 'neutral'],
  cheer: ['给我打气', 'happy-3', '慢慢来，我给你加油！', 'happy'],
  stretch: ['伸个懒腰', 'rb-relaxed', '一起放松一下肩膀吧。', 'relaxed'],
} as const;

const destinations = {
  computer: ['玩电脑', '我来玩一局，看看能收集多少颗星星。'],
  tv: ['看电视', '靠着沙发一起看会儿风景吧。'],
  tea: ['喝茶', '茶刚好温了，给你也留了一杯。'],
  seat: ['去沙发坐下', '这里软乎乎的，坐一会儿吧。'],
  stand: ['站起来', '起来活动一下。'],
  window: ['去窗边', '从这儿看，窗外好漂亮。'],
  center: ['回到中间', '我回来啦。'],
} as const;
export function destinationCue(id: keyof typeof destinations) {
  return destinations[id][1];
}
export type Action = keyof typeof gestures | keyof typeof destinations;

// Only act on short, explicit requests, never on quoted text or model output.
const phrases: [Action, RegExp][] = [
  ['wave', /^(?:向我|跟我|对我)?挥(?:挥|个|一下)?手(?:一下)?$/],
  ['laugh', /^(?:笑一笑|笑一下|笑一个|笑笑|一起笑)$/],
  ['nod', /^点(?:点|个|一下)?头$/],
  ['cheer', /^给我(?:加油|打打?气)$/],
  ['stretch', /^伸(?:个|一下)?懒腰$/],
  [
    'seat',
    /^(?:(?:走到|到|去|在|坐到|坐在)?沙发[上边]?)?(?:坐坐|坐下|坐一会儿?)$|^坐[在到]沙发上?$/,
  ],
  [
    'computer',
    /^(?:(?:去|在|到|坐在|坐到)电脑(?:桌)?(?:前|旁边?)?(?:坐下)?)?(?:去|来)?(?:玩|用|打开)(?:一?会儿?|一下)?电脑$|^(?:去|坐在|坐到)电脑(?:桌)?前(?:坐下)?$/,
  ],
  [
    'tv',
    /^(?:(?:去|到|在|坐在|坐到)沙发上?(?:坐下)?)?(?:去|一起|陪我)?看(?:会儿?|一会儿?|一下)?电视$/,
  ],
  [
    'tea',
    /^(?:(?:去|到|在|坐在|坐到)茶几(?:旁边?|边|前)?(?:坐下)?)?(?:去|一起|陪我)?喝(?:一?杯|一?口|点)?茶$/,
  ],
  ['stand', /^(?:站起来|起身|起来)$/],
  ['window', /^(?:走到|走去|去|到)窗[边前](?:看看)?$/],
  ['center', /^(?:回来|回到中间|回到原位|走回来)$/],
];
export function requestedAction(text: string) {
  const command = text
    .trim()
    .replace(/^(?:请|麻烦)?你?(?:能不能|可不可以|可以|能)?/, '')
    .replace(/(?:好不好|好吗|可以吗|一下吗|吧|呀|嘛|吗|啦)?[！!。?？~～]*$/, '');
  return phrases.find(([, pattern]) => pattern.test(command))?.[0];
}

export function startAction(viewer: Viewer, action: Action, home: boolean) {
  const nav = viewer.navigator;
  if (!nav) return { error: '正在准备人物，请稍候' };
  if (action in destinations && action !== 'stand') {
    if (!home) return { error: '请先切换到星灯小屋' };
    if (nav.movementLocked) return { error: '先在房间设置里解锁移动' };
  }
  if (viewer.dancing) viewer.resetToIdle();
  if (viewer.model?.currentPostureId) viewer.model.clearPosture();
  nav.interrupt();
  viewer.wake(3500);
  if (action in gestures) {
    const [label, clip, cue, emotion] = gestures[action as keyof typeof gestures];
    const seatedClip = {
      wave: 'world-sit-raise-hand',
      laugh: 'world-sit-cheer',
      nod: 'world-sit-nod',
      think: 'world-sit-look',
      cheer: 'world-sit-clap',
      stretch: 'world-sit-lean',
    }[action as keyof typeof gestures];
    const done = nav
      .playTouchClip(nav.sitting ? seatedClip : clip, false, emotion)
      .then(() => true);
    return { label, cue, done };
  }
  const [label, cue] = destinations[action as keyof typeof destinations];
  const move = async () => {
    if (action === 'seat') return nav.sitAtSeatId('sofa');
    if (action === 'computer' || action === 'tv' || action === 'tea')
      return nav.sitAtSeatId(action);
    if (action === 'stand') {
      if (nav.sitting) {
        if (!(await nav.standUp())) return false;
      } else nav.haltAndStand();
    } else {
      const windowSeat = action === 'window';
      if (!(await nav.walkTo(windowSeat ? -1.59 : 0, windowSeat ? -0.52 : 0))) return false;
    }
    if (nav !== viewer.navigator) return false;
    return true;
  };
  return { label, cue, done: move() };
}
