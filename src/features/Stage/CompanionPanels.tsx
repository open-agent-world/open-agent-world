import { getDanceIndex } from '@/services/dance';
import {
  Armchair,
  BookHeart,
  Camera,
  Check,
  ChevronRight,
  CloudRain,
  Coffee,
  Footprints,
  Heart,
  History,
  Home,
  Images,
  Library,
  Lock,
  Monitor,
  Music2,
  Pencil,
  PersonStanding,
  RotateCcw,
  Settings2,
  Smile,
  Stars,
  Sun,
  Sunset,
  Trash2,
  Tv,
  Upload,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { characters } from '@/constants/characters';
import { EMPTY_STAGE_NAME } from '@/constants/stage';
import { type Action, gestures } from '@/libs/dialogue/actions';
import { isPreview } from '@/libs/dialogue/preview';
import { stopVoice } from '@/libs/dialogue/say';
import { posturePresets } from '@/libs/emoteController/posturePresets';
import { HOME } from '@/libs/environment/homePlan';
import type { RoomId } from '@/libs/environment/housePlan';
import type { TouchPart } from '@/libs/vrmViewer/bodyTouch';
import { partnerNameLimit } from '@/libs/vrmViewer/localVrm';
import { useCharacterStore } from '@/store/character';
import { useDialogueStore, useJournal } from '@/store/dialogue';
import { useGlobalStore } from '@/store/global';
import { type Character, GenderEnum } from '@/types/character';

import { Album } from './Album';
import ChatHistory from './ChatHistory';
import { DayPanel, type HouseSession } from './HouseDay';
import { HouseMap } from './HouseMap';
import { MotionShelf, type useMotionCatalog } from './MotionShelf';
import { PhotoCapture, type PhotoSession, lightOptions, weatherOptions } from './PhotoCapture';
import { mergeSuggestion } from './interaction';
import type { useCompanion } from './useCompanion';
import type { MotionPlayer } from './useMotionPlayer';
import type { useSoundscape } from './useSoundscape';

const titles = {
  album: '本机相册',
  day: '她的一天 · Pi 实验',
  more: '更多功能',
  quick: '互动与演出',
  actors: '我的伙伴',
  environment: '房间与光线',
  history: '聊天记录',
  memory: '共同记忆',
  settings: '偏好设置',
  touch: '和她互动',
  camera: '镜头与拍照',
  topics: '聊点什么',
  sound: '房间声音',
  dance: '舞蹈与姿势',
  motions: '动作库 · VRMA',
};
const touchExamples: [TouchPart, string][] = [
  ['crown', '摸摸头'],
  ['cheek', '戳脸颊'],
  ['shoulder', '拍拍肩'],
  ['hand', '击个掌'],
  ['arm', '拉袖子'],
  ['chest', '轻碰前襟'],
  ['belly', '挠痒痒'],
  ['waist', '轻碰腰侧'],
  ['leg', '点点膝盖'],
  ['foot', '碰鞋尖'],
];
export type Panel = keyof typeof titles;
interface Props {
  albumShot?: string;
  beginCall: () => void;
  catalog: ReturnType<typeof useMotionCatalog>;
  character: Character;
  chat: ReturnType<typeof useCompanion>;
  chooseVrm: () => void;
  dance: string;
  dayBlock: string;
  focusDraft: () => void;
  fullscreen: () => void;
  immersive: () => void;
  importing: boolean;
  notice: string;
  notify: (text: string) => void;
  openAlbum: (shotId?: string) => void;
  panel: Panel;
  photo: PhotoSession;
  playDance: (title: string, src: string, audio: string) => void;
  player: MotionPlayer;
  resetView: () => void;
  room: RoomId;
  session: HouseSession;
  show: (name: Panel | null) => void;
  sound: ReturnType<typeof useSoundscape>;
  tools: () => void;
}

const ideas = [
  '今天有点累，可以陪我聊聊吗？',
  '给我讲一个发生在这间小屋的故事吧。',
  '我们玩个猜词游戏，你先出题。',
  '如果明天去野餐，你想带什么？',
  '说一件你记得的关于我的事。',
  '我们一起想想今晚吃什么吧。',
];

function Service() {
  const [status, setStatus] = useState<{
    host?: string;
    local: boolean;
    model: string;
    online: boolean | null;
  }>();
  const [check, setCheck] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    fetch('/api/companion', { signal: abort.signal })
      .then((res) => res.json())
      .then(setStatus)
      .catch(() => {
        if (!abort.signal.aborted) setStatus({ model: '连接失败', online: false, local: true });
      });
    return () => abort.abort();
  }, [check]);
  return (
    <>
      <div className="sh-row">
        <span>{status ? (status.local ? '本机模型' : '外部模型') : '正在检查模型…'}</span>
        <small>
          {status?.model}{' '}
          {status?.online === true ? ' · 已连接' : status?.online === false ? ' · 离线' : ''}
        </small>
      </div>
      {status?.online === false ? (
        <>
          <p>
            在项目目录执行 npm run model 启动对话服务。首次在 Windows 安装请先运行 npm run
            model:setup。
          </p>
          <button type="button" onClick={() => setCheck((c) => c + 1)}>
            重新检查
          </button>
        </>
      ) : null}
      {status && (
        <p>
          {status.local ? '对话由这台电脑处理。' : '对话和记忆会发送给 ' + status.host + '。'}
          记录存放在当前浏览器，按伙伴分别保留最近 300 条。
        </p>
      )}
    </>
  );
}

function VoiceSettings({ demo }: { demo: () => void }) {
  const { voiceURI, speed, configure, voice } = useDialogueStore();
  const [list, setList] = useState<ReturnType<typeof window.speechSynthesis.getVoices>>([]);
  useEffect(() => {
    const synth = window.speechSynthesis;
    if (!synth) return;
    const update = () => setList(synth.getVoices());
    update();
    synth.addEventListener('voiceschanged', update);
    return () => synth.removeEventListener('voiceschanged', update);
  }, []);
  return (
    <>
      <h3>语音</h3>
      <label className="sh-row">
        自动朗读回复
        <input
          type="checkbox"
          checked={voice}
          onChange={(e) => {
            stopVoice();
            configure({ voice: e.target.checked });
          }}
        />
      </label>
      <select
        aria-label="朗读声音"
        value={voiceURI}
        onChange={(e) => configure({ voiceURI: e.target.value })}
      >
        <option value="">跟随系统中文语音</option>
        {list.map((v, i) => (
          <option key={v.voiceURI + i} value={v.voiceURI}>
            {v.name}
          </option>
        ))}
      </select>
      <label className="sh-row">
        语速
        <input
          type="range"
          min=".7"
          max="1.5"
          step=".1"
          value={speed}
          onChange={(e) => configure({ speed: Number(e.target.value) })}
        />
        <small>{speed.toFixed(1)}×</small>
      </label>
      <button type="button" className="sh-soft" onClick={demo}>
        <Volume2 size={16} />
        试听声音
      </button>
      <p>输入框的麦克风仅听写，由你确认发送。识别和朗读由浏览器提供，可能使用在线服务。</p>
    </>
  );
}

function Performances({
  playDance,
  dance,
  viewer,
  close,
  notify,
}: Pick<Props, 'dance' | 'playDance' | 'notify'> & {
  close: () => void;
  viewer: ReturnType<typeof useGlobalStore.getState>['viewer'];
}) {
  const [songs, setSongs] = useState<{ audio: string; name: string; src: string; thumb: string }[]>(
    [],
  );
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const stop = new AbortController();
    getDanceIndex(stop.signal)
      .then((data) => {
        if (stop.signal.aborted) return;
        setLoaded(true);
        setSongs(data.dances);
      })
      .catch(() => {
        if (!stop.signal.aborted) setFailed(true);
      });
    return () => stop.abort();
  }, [attempt]);
  return (
    <>
      <h3>定格姿势</h3>
      <div className="sh-grid">
        {posturePresets.map((p) => (
          <button
            type="button"
            key={p.id}
            onClick={() => {
              if (!viewer.model?.vrm) return notify('正在准备人物，请稍候');
              if (viewer.dancing) viewer.resetToIdle();
              stopVoice();
              viewer.navigator?.interrupt();
              viewer.navigator?.leaveSeatInstant();
              viewer.model.applyPosture(p.id);
              viewer.portrait('full');
              close();
            }}
          >
            {p.name.split(' ')[0]}
          </button>
        ))}
      </div>
      <h3>随音乐跳舞</h3>
      {dance && (
        <button type="button" className="sh-cta" onClick={() => viewer.resetToIdle()}>
          停止演出
        </button>
      )}
      {!songs.length ? <p>{failed ? '舞蹈清单暂时无法读取' : loaded ? '本机尚未安装舞曲' : '正在读取舞蹈…'}</p> : null}
      {failed && (
        <button
          type="button"
          className="sh-soft"
          onClick={() => {
            setFailed(false);
            retry((n) => n + 1);
          }}
        >
          重新加载
        </button>
      )}
      {songs.map((song) => (
        <button
          type="button"
          key={song.src}
          className="sh-track"
          disabled={Boolean(dance)}
          onClick={() => playDance(song.name, song.src, song.audio)}
        >
          <Image width={40} height={40} unoptimized src={song.thumb} alt="" />
          <span>{song.name}</span>
          <Music2 size={16} />
        </button>
      ))}
    </>
  );
}

function EditVrm({
  character,
  close,
  notify,
}: {
  character: Character;
  close: () => void;
  notify: Props['notify'];
}) {
  const [name, setName] = useState(character.name);
  const [gender, setGender] = useState(character.gender);
  const [saving, setSaving] = useState(false);
  const update = useCharacterStore((s) => s.updateLocalCharacter);
  return (
    <form
      className="sh-model-form"
      onSubmit={async (event) => {
        event.preventDefault();
        setSaving(true);
        try {
          await update(character.id, name, gender);
          close();
          notify('伙伴资料已保存');
        } catch {
          setSaving(false);
          notify('保存失败，请检查名字和本机存储权限');
        }
      }}
    >
      <label>
        伙伴名字
        <input
          type="text"
          value={name}
          maxLength={partnerNameLimit}
          onChange={(event) => setName(event.target.value)}
          required
        />
      </label>
      <label>
        触摸动作
        <select value={gender} onChange={(event) => setGender(event.target.value as GenderEnum)}>
          <option value={GenderEnum.FEMALE}>女性角色动作</option>
          <option value={GenderEnum.MALE}>男性角色动作</option>
        </select>
      </label>
      <div className="sh-row">
        <button type="button" disabled={saving} onClick={close}>
          取消
        </button>
        <button type="submit" className="sh-cta" disabled={saving || !name.trim()}>
          保存资料
        </button>
      </div>
    </form>
  );
}

export default function CompanionPanels({
  albumShot,
  openAlbum,
  session,
  dayBlock,
  player,
  catalog,
  room,
  beginCall,
  focusDraft,
  resetView,
  fullscreen,
  chooseVrm,
  importing,
  notice,
  panel,
  show,
  character,
  chat,
  sound,
  tools,
  notify,
  photo,
  playDance,
  dance,
  immersive,
}: Props) {
  const { id, name } = character;
  const viewer = useGlobalStore((s) => s.viewer);
  const {
    interactive,
    toggleInteractive,
    moveLocked,
    toggleMoveLock,
    setCurrentCharacterId,
    localCharacters,
    removeLocalCharacter,
    libraryError,
    libraryReady,
  } = useCharacterStore();
  const {
    scene,
    sky,
    weather,
    atmosphereMotion,
    configure,
    volume,
    wander,
    patch,
    lockMode,
    lockDistance,
  } = useDialogueStore();
  const journal = useJournal(id);
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => show(null);
  const home = scene === 'home';
  const [editing, setEditing] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [editModel, setEditModel] = useState(false);
  const [removing, setRemoving] = useState(false);
  const custom = localCharacters.some((item) => item.id === id);
  const remove = async () => {
    setRemoving(true);
    try {
      await removeLocalCharacter(id);
      chat.stop();
      if (viewer.dancing) viewer.resetToIdle();
      notify('已移除本机模型，聊天记录和记忆已保留');
    } catch {
      notify('无法移除，请检查本机存储权限');
    } finally {
      setRemoving(false);
    }
  };
  const [persona, setPersona] = useState(journal.persona);
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const move = (action: Action) => {
    if (chat.act(action)) close();
  };
  const history = panel === 'history' || panel === 'memory';
  return (
    <dialog
      ref={dialog}
      aria-label={titles[panel]}
      className={panel === 'album' ? 'sh-panel sh-album-panel' : 'sh-panel'}
      onCancel={close}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
          close();
      }}
    >
      <header className="sh-row">
        <h2>{titles[panel]}</h2>
        <button type="button" title="关闭" aria-label="关闭" onClick={close}>
          <X size={20} />
        </button>
      </header>
      <div
        className={
          'sh-body ' +
          (panel === 'history' ? 'sh-history' : panel === 'motions' ? 'sh-motion-body' : '')
        }
      >
        {panel === 'motions' && <MotionShelf {...{ player, catalog, close }} />}
        {panel === 'album' && <Album initialShot={albumShot} openCamera={() => show('camera')} />}
        {panel === 'day' && (
          <DayPanel session={session} close={close} blocked={dayBlock} openShot={openAlbum} />
        )}
        {home && (panel === 'more' || panel === 'environment' || panel === 'touch') && (
          <button type="button" className="sh-soft sh-motion-open" onClick={() => show('day')}>
            <BookHeart size={18} />
            她的一天<small>Pi 自主生活实验</small>
            <ChevronRight size={17} />
          </button>
        )}
        {(panel === 'touch' || panel === 'dance' || panel === 'quick') && (
          <button type="button" className="sh-soft sh-motion-open" onClick={() => show('motions')}>
            <Library size={18} />
            动作库
            <small>{catalog.busy ? '正在导入…' : '浏览与导入 VRMA'}</small>
            <ChevronRight size={17} />
          </button>
        )}
        {panel === 'quick' && (
          <>
            <div className="sh-grid sh-shortcuts">
              <button type="button" onClick={() => show('touch')}>
                <Smile size={22} />
                和她互动
              </button>
              <button type="button" onClick={() => show('dance')}>
                <Music2 size={22} />
                舞蹈与姿势
              </button>
              <button type="button" onClick={() => show('camera')}>
                <Camera size={22} />
                镜头与拍照
              </button>
              <button
                type="button"
                onClick={() => {
                  close();
                  resetView();
                }}
              >
                <RotateCcw size={22} />
                复位
              </button>
            </div>
            <button type="button" className="sh-link" onClick={() => show('topics')}>
              <Stars size={17} />
              话题灵感
              <ChevronRight size={17} />
            </button>
            <button type="button" className="sh-link" onClick={() => show('sound')}>
              <Music2 size={17} />
              房间声音
              <ChevronRight size={17} />
            </button>
          </>
        )}
        {panel === 'more' && (
          <>
            <button type="button" className="sh-link" onClick={() => openAlbum()}>
              <Images size={18} /> 本机相册 <ChevronRight size={17} />
            </button>
            <button type="button" className="sh-link" onClick={() => show('environment')}>
              <Sun size={18} /> 房间与光线 <ChevronRight size={17} />
            </button>
            <button type="button" className="sh-link" onClick={() => show('history')}>
              <History size={18} />
              聊天记录
              <ChevronRight size={17} />
            </button>
            <button type="button" className="sh-link" onClick={() => show('memory')}>
              <Heart size={18} />
              共同记忆
              <ChevronRight size={17} />
            </button>
            <button type="button" className="sh-link" onClick={() => show('settings')}>
              <Settings2 size={18} />
              偏好设置
              <ChevronRight size={17} />
            </button>
            <button
              type="button"
              className="sh-link"
              onClick={() => {
                close();
                fullscreen();
              }}
            >
              切换全屏
              <ChevronRight size={17} />
            </button>
            <a className="sh-link" href="/credits" target="_blank" rel="noopener noreferrer">
              项目来源与许可
              <ChevronRight size={17} />
            </a>
            <button type="button" className="sh-link" onClick={immersive}>
              隐藏界面
              <ChevronRight size={17} />
            </button>
          </>
        )}
        {history && (
          <>
            <div className="sh-tabs">
              <button
                type="button"
                aria-pressed={panel === 'history'}
                onClick={() => show('history')}
              >
                对话
              </button>
              <button
                type="button"
                aria-pressed={panel === 'memory'}
                onClick={() => show('memory')}
              >
                记忆 · {journal.notes.length}
              </button>
            </div>
            <ChatHistory
              key={panel + id}
              id={id}
              name={name}
              memory={panel === 'memory'}
              busy={chat.pending}
              stop={chat.stop}
              replay={chat.replay}
              notify={notify}
            />
          </>
        )}
        {panel === 'actors' && (
          <>
            <div className="sh-row sh-current-actor">
              <span title={name}>{name}</span>
              <small>
                相识第{' '}
                {journal.since
                  ? 1 + Math.max(0, Math.floor((Date.now() - journal.since) / 86_400_000))
                  : 1}{' '}
                天 · 已聊 {journal.turns} 次
              </small>
            </div>
            <div className="sh-actors">
              <button
                type="button"
                className="sh-import"
                onClick={chooseVrm}
                disabled={!libraryReady || importing || removing}
                aria-busy={importing}
              >
                <span>
                  <Upload size={23} />
                </span>
                {importing ? '导入中…' : '导入 VRM'}
              </button>
              {[...localCharacters, ...characters].map((c) => (
                <button
                  type="button"
                  aria-pressed={c.id === id}
                  disabled={importing || removing}
                  key={c.id}
                  onClick={() => {
                    if (c.id !== id) {
                      chat.stop();
                      if (viewer.dancing) viewer.resetToIdle();
                      setCurrentCharacterId(c.id);
                    }
                    close();
                  }}
                >
                  <Image width={56} height={56} unoptimized src={c.avatar} alt="" />
                  <span title={c.name}>{c.name}</span>
                  {c.id === id && <Check size={14} />}
                </button>
              ))}
            </div>
            <small>
              {libraryError
                ? '暂时无法读取本机模型库，请检查浏览器存储权限。'
                : '也可把 .vrm 文件拖到舞台。模型只保存在当前浏览器。'}
            </small>
            {custom && editModel && (
              <EditVrm character={character} notify={notify} close={() => setEditModel(false)} />
            )}
            {custom &&
              !editModel &&
              (confirmRemove ? (
                <div className="sh-remove-model">
                  <p>移除「{name}」的本机模型？聊天记录和记忆会保留，重新导入同一文件即可恢复。</p>
                  <div className="sh-row">
                    <button
                      type="button"
                      disabled={removing}
                      onClick={() => setConfirmRemove(false)}
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      className="sh-cta"
                      disabled={removing || importing}
                      onClick={remove}
                    >
                      确认移除
                    </button>
                  </div>
                </div>
              ) : (
                <div className="sh-row">
                  <button
                    type="button"
                    className="sh-soft"
                    disabled={importing}
                    onClick={() => setEditModel(true)}
                  >
                    <Pencil size={15} />
                    编辑资料
                  </button>
                  <button type="button" disabled={importing} onClick={() => setConfirmRemove(true)}>
                    <Trash2 size={15} />
                    移除此模型
                  </button>
                </div>
              ))}
            <h3>和{name}的相处方式</h3>
            {editing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  patch(id, { persona: persona.trim() });
                  setEditing(false);
                }}
              >
                <textarea
                  value={persona}
                  aria-label="说话风格"
                  placeholder="例如，话少一点，喜欢分享生活的小事"
                  maxLength={320}
                  onChange={(e) => setPersona(e.target.value)}
                />
                <div className="sh-row">
                  <button
                    type="button"
                    onClick={() => {
                      setPersona(journal.persona);
                      setEditing(false);
                    }}
                  >
                    取消
                  </button>
                  <button type="submit" className="sh-cta">
                    保存
                  </button>
                </div>
              </form>
            ) : (
              <>
                <p>{journal.persona || '温柔活泼，像熟悉的朋友。'}</p>
                <button type="button" className="sh-soft" onClick={() => setEditing(true)}>
                  编辑说话风格
                </button>
              </>
            )}
            <button type="button" className="sh-link" onClick={() => show('memory')}>
              共同记忆 <ChevronRight size={18} />
            </button>
          </>
        )}
        {panel === 'environment' && (
          <>
            <div className="sh-tabs">
              <button
                type="button"
                aria-pressed={home}
                onClick={() => configure({ scene: 'home' })}
              >
                <Home size={17} />
                {HOME}
              </button>
              <button
                type="button"
                aria-pressed={!home}
                onClick={() => {
                  configure({ scene: 'empty' });
                }}
              >
                <Stars size={16} />
                {EMPTY_STAGE_NAME}
              </button>
            </div>
            {home ? (
              <>
                <HouseMap room={room} locked={moveLocked} close={close} notify={notify} />
                <h3>窗外时光</h3>
                <div className="sh-choices">
                  {lightOptions.map(({ id: key, label, Icon }) => (
                    <button
                      type="button"
                      key={key}
                      aria-pressed={sky === key}
                      data-sky={key}
                      onClick={() => configure({ sky: key })}
                    >
                      <Icon size={22} />
                      {label}
                    </button>
                  ))}
                </div>
                <h3>窗外风景</h3>
                <div className="sh-choices sh-weather" role="group" aria-label="窗外风景">
                  {weatherOptions.map(({ id: key, label, Icon }) => (
                    <button
                      key={key}
                      type="button"
                      data-weather={key}
                      aria-pressed={weather === key}
                      onClick={() => configure({ weather: key })}
                    >
                      <Icon size={20} />
                      {label}
                    </button>
                  ))}
                </div>
                {weather === 'rain' ? (
                  <button
                    className="sh-link"
                    type="button"
                    onClick={() => sound.play(sound.sound === 'rain' ? 'silent' : 'rain')}
                  >
                    <CloudRain size={16} />
                    {sound.sound === 'rain' ? '关闭雨声' : '配上雨声'}
                  </button>
                ) : weather === 'clear' && sky === 'night' ? (
                  <small>偶尔会有流星划过窗外。</small>
                ) : null}
                <label className="sh-row">
                  <span>
                    <Wind size={16} /> 氛围动效
                  </span>
                  <select
                    value={atmosphereMotion}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (value === 'system' || value === 'on' || value === 'off')
                        configure({ atmosphereMotion: value });
                    }}
                  >
                    <option value="system">跟随系统</option>
                    <option value="on">开启</option>
                    <option value="off">静止</option>
                  </select>
                </label>
                <h3>自由活动</h3>
                <label className="sh-row">
                  <span>
                    <Lock size={16} /> 锁定移动
                  </span>
                  <input type="checkbox" checked={moveLocked} onChange={toggleMoveLock} />
                </label>
                <label className="sh-row">
                  <span>
                    <Footprints size={16} /> 偶尔在屋里走走
                  </span>
                  <input
                    type="checkbox"
                    disabled={moveLocked}
                    checked={wander && !moveLocked}
                    onChange={(e) => configure({ wander: e.target.checked })}
                  />
                </label>
                <p>
                  解锁后点地面走动，点电脑、沙发、电视或茶几互动。也可以去庭院，点茶亭长椅坐坐。
                </p>
              </>
            ) : (
              <button type="button" className="sh-soft" onClick={() => viewer.toggleGrid()}>
                显示或隐藏网格
              </button>
            )}
            <button type="button" className="sh-link" onClick={() => show('sound')}>
              房间声音
              <ChevronRight size={17} />
            </button>
          </>
        )}
        {panel === 'touch' && (
          <>
            <details className="sh-touch-guide">
              <summary>
                <Heart size={16} />
                触摸回应<small>{interactive ? '试试不同部位' : '已关闭'}</small>
                <ChevronRight size={16} />
              </summary>
              {!interactive ? (
                <button type="button" className="sh-soft" onClick={toggleInteractive}>
                  开启触摸回应
                </button>
              ) : dance || player.active || viewer.navigator?.isWalking ? (
                <p>等当前动作结束后，再轻触她试试。</p>
              ) : (
                <>
                  <p>直接轻触她，或选一个动作试试。碰左手和右手，她会用对应的手回应。</p>
                  <div className="sh-grid">
                    {touchExamples.map(([part, label]) => (
                      <button
                        type="button"
                        key={part}
                        onClick={() => {
                          close();
                          viewer.respondToTouch({ part, side: 'right' });
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </details>
            <div className="sh-grid">
              {Object.entries(gestures).map(([action, [label]]) => (
                <button type="button" key={action} onClick={() => move(action as Action)}>
                  {label}
                </button>
              ))}
            </div>
            <p>也可以直接说「挥挥手」{home ? '或「去窗边看看」' : ''}。</p>
            {home && (
              <>
                <h3>在小屋里</h3>
                {moveLocked ? (
                  <button type="button" className="sh-link" onClick={toggleMoveLock}>
                    <Lock size={15} />
                    解锁移动
                    <ChevronRight size={17} />
                  </button>
                ) : null}
                <div className="sh-grid sh-furniture">
                  <button type="button" disabled={moveLocked} onClick={() => move('computer')}>
                    <Monitor size={18} />
                    玩电脑
                  </button>
                  <button type="button" disabled={moveLocked} onClick={() => move('tv')}>
                    <Tv size={18} />
                    看电视
                  </button>
                  <button type="button" disabled={moveLocked} onClick={() => move('tea')}>
                    <Coffee size={18} />
                    喝茶
                  </button>
                </div>
                <div className="sh-grid">
                  <button type="button" disabled={moveLocked} onClick={() => void move('seat')}>
                    <Armchair size={17} />
                    沙发坐坐
                  </button>
                  <button type="button" onClick={() => void move('stand')}>
                    <PersonStanding size={17} />
                    站起来
                  </button>
                  <button type="button" disabled={moveLocked} onClick={() => void move('window')}>
                    <Sunset size={16} />
                    去窗边
                  </button>
                  <button type="button" disabled={moveLocked} onClick={() => void move('center')}>
                    <Footprints size={16} />
                    回到中间
                  </button>
                </div>
              </>
            )}
            {!isPreview() && (
              <button type="button" className="sh-link" onClick={tools}>
                更多舞台工具
                <ChevronRight size={17} />
              </button>
            )}
          </>
        )}
        {panel === 'dance' && <Performances {...{ dance, playDance, viewer, close, notify }} />}
        {panel === 'topics' &&
          ideas.map((t) => (
            <button
              type="button"
              className="sh-link"
              key={t}
              onClick={() => {
                const draft = mergeSuggestion(journal.draft, t);
                if (draft === null) return notify('草稿较长，请先缩短内容再添加话题');
                patch(id, { draft });
                focusDraft();
              }}
            >
              <span>{t}</span>
              <ChevronRight size={16} />
            </button>
          ))}
        {panel === 'camera' && (
          <>
            <div className="sh-grid">
              {!viewer.cameraLocked &&
                (['chat', 'close', 'full'] as const).map((mode, i) => (
                  <button
                    type="button"
                    key={mode}
                    onClick={() => {
                      viewer.portrait(mode);
                      close();
                    }}
                  >
                    {['默认镜头', '近景', '全身'][i]}
                  </button>
                ))}
              <button type="button" onClick={immersive}>
                隐藏界面
              </button>
            </div>
            {!photo.frame && (
              <>
                <p>
                  {viewer.cameraLocked
                    ? '已锁定' +
                      { half: '半身像', full: '全身像', custom: '自定义镜头' }[lockMode] +
                      '。可在偏好设置中切换景别。'
                    : '拖动画面旋转镜头，滚轮或双指缩放。'}
                </p>
                <div className="sh-camera-format">
                  <b>4K · PNG</b>
                  <small>
                    保留当前画幅，长边 3840 像素。照片只含人物和布景，自动存入本机相册。
                  </small>
                </div>
              </>
            )}
            <PhotoCapture photo={photo} />
            <button
              type="button"
              className="sh-link"
              disabled={!!photo.pending}
              onClick={() => openAlbum()}
            >
              <Images size={18} /> 本机相册 <ChevronRight size={17} />
            </button>
          </>
        )}
        {panel === 'sound' && (
          <>
            <div className="sh-choices">
              <button
                type="button"
                aria-pressed={sound.sound === 'bells'}
                onClick={() => sound.play('bells')}
              >
                <Music2 size={19} />
                八音盒
              </button>
              <button
                type="button"
                aria-pressed={sound.sound === 'rain'}
                onClick={() => sound.play('rain')}
              >
                <CloudRain size={19} />
                细雨
              </button>
              <button
                type="button"
                aria-pressed={sound.sound === 'silent'}
                onClick={() => sound.play('silent')}
              >
                <VolumeX size={19} />
                安静
              </button>
            </div>
            <label className="sh-row">
              音量
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={volume}
                onChange={(e) => configure({ volume: Number(e.target.value) })}
              />
              <small>{Math.round(volume * 100)}%</small>
            </label>
          </>
        )}
        {panel === 'settings' && (
          <>
            <h3>锁定人物时的景别</h3>
            <div className="sh-tabs sh-lock-tabs" role="group" aria-label="锁定人物时的景别">
              {(['half', 'full', 'custom'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={lockMode === mode}
                  onClick={() => configure({ lockMode: mode })}
                >
                  {{ half: '半身像', full: '全身像', custom: '自定义' }[mode]}
                </button>
              ))}
            </div>
            {lockMode === 'custom' && (
              <div className="sh-lock-distance">
                <label htmlFor="lock-distance">
                  镜头距离 <output>{lockDistance}%</output>
                </label>
                <div className="sh-row">
                  近
                  <input
                    type="range"
                    id="lock-distance"
                    aria-label="镜头距离"
                    min={0}
                    max={100}
                    step={1}
                    value={lockDistance}
                    aria-valuetext={lockDistance + '%'}
                    onChange={(event) =>
                      configure({ lockDistance: event.currentTarget.valueAsNumber })
                    }
                  />
                  远
                </div>
              </div>
            )}
            <p>
              {viewer.cameraLocked
                ? '镜头已锁定，切换后立即生效。'
                : '点击「锁定人物」后生效，自由镜头不受影响。'}
            </p>
            {isPreview() ? (
              <p>交互预演使用临时记录，不连接对话服务，也不会开启麦克风。</p>
            ) : (
              <Service />
            )}
            <VoiceSettings demo={() => chat.replay('你好呀，我是' + name + '。很高兴见到你。')} />
            <h3>连续语音</h3>
            <p>
              开启后每次说完会自动发送识别出的文字。她读完回复后会继续听，切到后台或按「结束」就会停止。
            </p>
            <button type="button" className="sh-cta" onClick={beginCall}>
              开启连续语音
            </button>
            <h3>人物互动</h3>
            <label className="sh-row">
              <span>
                <Heart size={15} /> 触摸回应
              </span>
              <input type="checkbox" checked={interactive} onChange={toggleInteractive} />
            </label>
            {!isPreview() && (
              <>
                <button type="button" className="sh-link" onClick={tools}>
                  舞台工具与资源库
                  <ChevronRight size={17} />
                </button>
                <Link className="sh-link" href="/touch">
                  <span>
                    <Settings2 size={16} /> 自定义触摸动作
                  </span>
                  <ChevronRight size={17} />
                </Link>
              </>
            )}
            <a className="sh-link" href="/credits" target="_blank" rel="noopener noreferrer">
              项目来源与许可
              <ChevronRight size={17} />
            </a>
            <button type="button" className="sh-link" onClick={immersive}>
              隐藏界面
              <ChevronRight size={17} />
            </button>
          </>
        )}
      </div>
      {notice && (
        <div className="sh-panel-notice" role="status">
          {notice}
        </div>
      )}
    </dialog>
  );
}
