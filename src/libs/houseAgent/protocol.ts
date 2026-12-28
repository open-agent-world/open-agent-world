import { z } from 'zod';

import { gestures } from '@/libs/dialogue/actions';
import { type RoomId, doors, rooms } from '@/libs/environment/housePlan';

export { mirrorSpot } from '@/libs/environment/housePlan';
export const walkBounds = { minX: -9.7, maxX: 9.7, minZ: -18, maxZ: 8.5 };
export const startHour = 7,
  endHour = 23;
export const dayLight = (hour: number) => (hour >= 19 ? 'night' : hour >= 17 ? 'sunset' : 'sunny');
export const clockLabel = (hour: number) => String(hour).padStart(2, '0') + ':00';
export const placeName = (id: RoomId) => rooms[id].level + 1 + 'F · ' + rooms[id].name;
export const doorNames = doors.map((d) => d.id);
export const places = Object.keys(rooms) as RoomId[];
export const shots = { portrait: '人像', landscape: '风景' } as const;
export const furniture = {
  tea: '坐下喝茶',
  tv: '看电视',
  computer: '玩电脑',
  sofa: '坐沙发',
  bench: '坐在长凳上',
} as const;
export const gestureNames = Object.keys(gestures) as (keyof typeof gestures)[];
const keys = <T extends string>(values: T[]) => z.enum(values as [T, ...T[]]);
const yaw = z.number().finite().min(-180).max(180);
const short = z.string().trim().min(1).max(66);
const entry = z.object({ seen: short, note: short }).strict();

export const decision = z.discriminatedUnion('tool', [
  entry.extend({
    tool: z.literal('walk_to'),
    x: z.number().min(walkBounds.minX).max(walkBounds.maxX),
    z: z.number().min(walkBounds.minZ).max(walkBounds.maxZ),
    floor: z.union([z.literal(1), z.literal(2)]),
    yaw,
  }),
  entry.extend({
    tool: z.literal('use_furniture'),
    item: keys(Object.keys(furniture) as (keyof typeof furniture)[]),
  }),
  entry.extend({
    tool: z.literal('take_photo'),
    place: keys(places),
    shot: keys(Object.keys(shots) as (keyof typeof shots)[]),
    yaw,
  }),
  entry.extend({ tool: z.literal('turn'), yaw }),
  entry.extend({ tool: z.literal('door'), door: keys(doorNames), open: z.boolean() }),
  entry.extend({ tool: z.literal('gesture'), gesture: keys(gestureNames) }),
  entry.extend({ tool: z.literal('mirror') }),
  entry.extend({ tool: z.literal('stay') }),
  entry.extend({ tool: z.literal('diary'), note: z.string().trim().min(1).max(240) }),
]);
export type Decision = z.infer<typeof decision>;
export type PhotoAction = Extract<Decision, { tool?: 'take_photo' }>;
export const observation = z.object({
  x: z.number().finite(),
  z: z.number().finite(),
  yaw,
  room: keys(places),
  elevation: z.number().finite(),
  sitting: z.enum(['tea', 'computer', 'tv', 'sofa', 'bench', 'standing']),
  open: z.array(keys(doorNames)).max(doorNames.length),
});
export type Observation = z.infer<typeof observation>;
export const recordSchema = z.object({
  hour: z.number().int().min(startHour).max(endHour),
  action: decision,
  result: z.string().max(100),
  at: observation,
  ok: z.boolean(),
  photoId: z
    .string()
    .regex(/^[\w-]{1,80}$/)
    .optional(),
});
export type DayEntry = z.infer<typeof recordSchema>;
export const dayRequest = z
  .object({
    name: z.string().trim().min(1).max(80),
    wish: z.string().max(120),
    hour: z.number().int().min(startHour).max(endHour),
    at: observation,
    photosPaused: z.boolean().optional(),
    history: z.array(recordSchema).max(endHour - startHour),
    image: z
      .string()
      .max(360_000)
      .regex(/^data:image\/jpeg;base64,\/9j\/[\d+/A-Za-z]+={0,2}$/),
  })
  .strict();
export type DayRequest = z.infer<typeof dayRequest>;

export function describeAction(a: Decision) {
  switch (a.tool) {
    case 'walk_to':
      return '步行至 ' + a.floor + 'F (' + a.x + ', ' + a.z + ')';
    case 'use_furniture':
      return furniture[a.item];
    case 'take_photo':
      return rooms[a.place].name + ' · 拍' + shots[a.shot];
    case 'mirror':
      return '去主卧照镜子';
    case 'turn':
      return '转向 ' + a.yaw + '°';
    case 'gesture':
      return gestures[a.gesture][0];
    case 'door':
      return (
        (a.open ? '开门' : '关门') + ' · ' + rooms[doors.find((d) => d.id === a.door)!.to].name
      );
    case 'stay':
      return '原地停留';
    case 'diary':
      return '晚安日记';
  }
}
