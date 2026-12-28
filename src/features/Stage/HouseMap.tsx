import {
  Armchair,
  Bath,
  BedDouble,
  BookOpen,
  ChefHat,
  Coffee,
  Columns3,
  DoorClosed,
  DoorOpen,
  Eye,
  Fence,
  Flower2,
  Footprints,
  type LucideIcon,
  MapPin,
  Telescope,
  TreeDeciduous,
  Waves,
} from 'lucide-react';
import { useEffect, useState } from 'react';

import { type RoomId, doors, rooms } from '@/libs/environment/housePlan';
import { useGlobalStore } from '@/store/global';

import './houseMap.css';

const areas = [
  { id: 'upper', label: '2F', stops: ['bath', 'bedroom', 'study', 'balcony'] },
  { id: 'main', label: '1F', stops: ['kitchen', 'garden', 'hall', 'lounge'] },
  { id: 'court', label: '庭院', stops: ['maple', 'veranda', 'pond', 'bridge', 'pavilion'] },
] as const;
const icons: Record<RoomId, LucideIcon> = {
  kitchen: ChefHat,
  lounge: Armchair,
  hall: Footprints,
  garden: Flower2,
  bath: Bath,
  bedroom: BedDouble,
  study: BookOpen,
  balcony: Telescope,
  veranda: Columns3,
  maple: TreeDeciduous,
  pond: Waves,
  bridge: Fence,
  pavilion: Coffee,
};

// The drawing sits behind the HTML controls. Its bridge lines up with the
// veranda and pavilion at 57% of the plan's width, even in a narrow drawer.
function Courtyard() {
  return (
    <svg
      className="sh-courtyard"
      aria-hidden="true"
      viewBox="0 0 300 150"
      preserveAspectRatio="none"
      fill="none"
      strokeLinecap="round"
    >
      <ellipse cx="144" cy="77" rx="92" ry="43" fill="#74c6cc30" stroke="#a2ece452" />
      <g stroke="#a2ece462">
        <path d="M78 51q35-20 68-14M187 113q17-3 33-15M91 103q12 7 30 8" />
        <path d="M214 63q4 3 8 0t8 0m-19 5q4 3 8 0t8 0M100 81q4 3 8 0t8 0m-12 5q4 3 8 0t8 0" />
      </g>
      <path
        d="M171 20C116 5 39 10 37 76S95 136 171 130C290 119 294 24 171 20Z"
        stroke="#ffdda888"
        strokeWidth="3"
        strokeDasharray="1 7"
      />
      <path d="M171 0V130" stroke="#eab88a65" strokeWidth="18" />
      <path d="M171 0V130" stroke="#493632ac" strokeWidth="18" strokeDasharray="1 5" />
      <path d="M161 0V130M181 0V130" stroke="#ffd9a992" />
      <g fill="#7abe9133" stroke="#b7daa84f">
        <circle cx="262" cy="16" r="21" />
        <circle cx="284" cy="30" r="15" />
        <circle cx="282" cy="113" r="19" />
        <circle cx="253" cy="130" r="23" />
        <circle cx="271" cy="142" r="15" />
        <circle cx="15" cy="131" r="25" />
        <circle cx="43" cy="144" r="14" />
      </g>
    </svg>
  );
}

export function HouseMap({
  room,
  locked,
  close,
  notify,
}: {
  close: () => void;
  locked: boolean;
  notify: (message: string) => void;
  room: RoomId;
}) {
  const viewer = useGlobalStore((s) => s.viewer);
  const [, refresh] = useState(0);
  useEffect(() => {
    viewer.onDoorsChange = () => refresh((n) => n + 1);
    return () => {
      viewer.onDoorsChange = undefined;
    };
  }, [viewer]);
  const unavailable = () => {
    if (locked) return '请先在下方关闭「锁定移动」。';
    if (viewer.dancing) return '请先结束舞蹈再出发。';
    if (!viewer.navigator) return '正在加载人物，请稍候。';
  };
  const reason = unavailable();
  const visit = (id: RoomId) => {
    const blocked = unavailable();
    if (blocked) return notify(blocked);
    close();
    void viewer.visitRoom(id);
  };
  const nearby = doors.filter((d) => d.from === room || d.to === room);
  return (
    <section className="sh-house" aria-label="房屋导览">
      <div className="sh-map-guide">
        <strong>
          <MapPin size={15} aria-hidden="true" />
          {rooms[room].name}
        </strong>
        <small role="status">{reason || '点选目的地，沿途会自动开门。'}</small>
      </div>
      {areas.map(({ id: area, label, stops }) => (
        <div className="sh-storey" data-area={area} key={area} role="group" aria-label={label}>
          <strong aria-hidden="true">{label}</strong>
          <div className="sh-rooms">
            {area === 'court' && <Courtyard />}
            {area === 'upper' && <span className="sh-map-void">客厅挑空</span>}
            {stops.map((id) => {
              const Icon = icons[id];
              return (
                <button
                  key={id}
                  style={{ gridArea: id }}
                  data-stop={id}
                  type="button"
                  aria-label={'前往' + rooms[id].name}
                  disabled={!!reason}
                  aria-current={id === room ? 'location' : undefined}
                  onClick={() => visit(id)}
                >
                  <Icon size={17} aria-hidden="true" />
                  {rooms[id].name}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {nearby.length > 0 && (
        <div className="sh-doors">
          {nearby.map((d) => {
            const other = rooms[d.from === room ? d.to : d.from];
            const open = viewer.isDoorOpen(d.id);
            const Icon = open ? DoorOpen : DoorClosed;
            return (
              <div className="sh-row" key={d.id}>
                <span>
                  <Icon size={16} />
                  通往{other.name}
                </span>
                {!viewer.cameraLocked && (
                  <button
                    type="button"
                    aria-label={'查看通往' + other.name + '的门'}
                    disabled={viewer.dancing || !viewer.navigator || viewer.navigator.isWalking}
                    onClick={() => {
                      close();
                      viewer.lookAtDoor(d.id);
                    }}
                  >
                    <Eye size={15} />
                    查看
                  </button>
                )}
                <button
                  type="button"
                  aria-label={(open ? '关闭' : '打开') + '通往' + other.name + '的门'}
                  onClick={() => {
                    if (!viewer.toggleDoor(d.id)) notify('请先让她离开门口');
                  }}
                >
                  {open ? '关门' : '开门'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
