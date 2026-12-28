'use client';

import {
  Aperture,
  Camera,
  ChevronDown,
  Eye,
  Heart,
  History,
  ListMusic,
  Maximize,
  MessageCircle,
  Minimize,
  MoreHorizontal,
  Music2,
  Pause,
  PhoneOff,
  RotateCcw,
  RotateCw,
  ScanFace,
  Settings2,
  SkipForward,
  Smile,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

import { EMPTY_STAGE_NAME } from '@/constants/stage';
import CharacterViewer from '@/features/CharacterViewer';
import { isPreview } from '@/libs/dialogue/preview';
import { isSpeaking, stopVoice, subscribeSpeech } from '@/libs/dialogue/say';
import type { HomeActivity } from '@/libs/environment/homePlan';
import { type RoomId, rooms } from '@/libs/environment/housePlan';
import { dayLight } from '@/libs/houseAgent/protocol';
import type { TouchFeedback } from '@/libs/vrmViewer/bodyTouch';
import { characterSelectors, useCharacterStore } from '@/store/character';
import { useDialogueStore } from '@/store/dialogue';
import { useGlobalStore } from '@/store/global';

import { ActivityBar, type Transition } from './ActivityBar';
import './Album.css';
import CompanionPanels, { type Panel } from './CompanionPanels';
import { DayBadge, useHouseDay } from './HouseDay';
import InputBar from './InputBar';
import { useMotionCatalog } from './MotionShelf';
import { lightOptions, takePhoto, usePhotoCapture } from './PhotoCapture';
import { PreviewTools } from './PreviewTools';
import './houseDay.css';
import './motions.css';
import './presence.css';
import { StageSongs, songQueue } from './songRequest';
import './touch.css';
import { useCompanion } from './useCompanion';
import { useMotionPlayer } from './useMotionPlayer';
import { useSoundscape } from './useSoundscape';
import { useStageSurface } from './useStageSurface';
import { useVoiceChat } from './useVoiceChat';

const Settings = dynamic(() => import('./Settings'), { ssr: false });
const tools = [
  { id: 'touch', label: '互动', Icon: Smile },
  { id: 'dance', label: '舞蹈', Icon: Music2 },
  { id: 'camera', label: '拍照', Icon: Camera },
] as const;

function Clock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <time>
      {now.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false })}
    </time>
  );
}

export default function Stage() {
  const character = useCharacterStore(characterSelectors.currentCharacter);
  const libraryReady = useCharacterStore((s) => s.libraryReady);
  const interactive = useCharacterStore((s) => s.interactive);
  const { viewer, showChatSidebar, setChatSidebar } = useGlobalStore();
  const { name, id, avatar } = character;
  const scene = useDialogueStore((s) => s.scene);
  const sky = useDialogueStore((s) => s.sky);
  const voice = useDialogueStore((s) => s.voice);
  const configure = useDialogueStore((s) => s.configure);
  const volume = useDialogueStore((s) => s.volume);
  const storageIssue = useDialogueStore((s) => s.storageIssue);
  const hydrated = useDialogueStore((s) => s.hydrated);
  const turns = useDialogueStore((s) => s.journals[id]?.turns ?? 0);
  const [panel, show] = useState<Panel | null>(null);
  const [albumShot, setAlbumShot] = useState<string>();
  const openAlbum = (shotId?: string) => {
    setAlbumShot(shotId);
    show('album');
  };
  const [immersive, setImmersive] = useState(false);
  const [full, setFull] = useState(false);
  const [focusUser, setFocusUser] = useState(false);
  const [cameraLocked, setCameraLocked] = useState(false);
  const lockMode = useDialogueStore((s) => s.lockMode);
  const lockDistance = useDialogueStore((s) => s.lockDistance);
  const lockLabel = { half: '半身像', full: '全身像', custom: '自定义镜头' }[lockMode];
  useEffect(() => {
    viewer.setCameraLocked(cameraLocked, lockMode === 'custom' ? lockDistance : lockMode);
  }, [viewer, cameraLocked, lockMode, lockDistance]);
  useEffect(() => () => viewer.setCameraLocked(false), [viewer]);
  useEffect(() => () => viewer.setUserFocus(false), [viewer]);
  const [notice, setNotice] = useState('');
  const [dance, setDance] = useState('');
  const [danceChat, setDanceChat] = useState(false);
  const [importing, setImporting] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const timer = useRef<number>();
  const notify = useCallback((message: string) => {
    setNotice(message);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setNotice(''), 3100);
  }, []);
  const [transition, setTransition] = useState<Transition>(null);
  const player = useMotionPlayer(viewer, id, notify);
  const catalog = useMotionCatalog(panel === 'motions', notify);
  useEffect(() => player.stop, [scene, player.stop]);
  const [retrySong, setRetrySong] = useState<[string, string, string, string?]>();
  const [preview, setPreview] = useState(false);
  const [modelState, setModelState] = useState<{
    id: string;
    status: 'ready' | 'loading' | 'failed';
  }>();
  const [reload, setReload] = useState(0);
  const [furniture, setFurniture] = useState<HomeActivity>();
  const [room, setRoom] = useState<RoomId>(viewer.room);
  const [seat, setSeat] = useState<{ confirm: () => void; label?: string; x: number; y: number }>();
  const [touch, setTouch] = useState<TouchFeedback & { stamp: number }>();
  // Only menu previews borrow the camera. Direct taps keep the user's framing.
  const previewFeet =
    !touch?.screen && (touch?.part === 'leg' || touch?.part === 'foot') && !player.active;
  useEffect(() => {
    if (!previewFeet) return;
    viewer.frameLibraryMotion(true, 'feet');
    return () => viewer.frameLibraryMotion(false);
  }, [previewFeet, viewer]);
  useEffect(() => {
    if (!touch) return;
    const timer = window.setTimeout(() => setTouch(undefined), 2450);
    return () => window.clearTimeout(timer);
  }, [touch]);
  useEffect(() => {
    setTouch(undefined);
    if (!interactive || dance || transition || player.active)
      viewer.model?.emoteController?.touch?.cancel();
  }, [viewer, interactive, id, scene, dance, transition, player.active]);
  useEffect(() => {
    if (panel) setTouch(undefined);
  }, [panel]);
  const onLoadState = useCallback((id: string, status: 'ready' | 'loading' | 'failed') => {
    if (characterSelectors.currentCharacterId(useCharacterStore.getState()) === id)
      setModelState({ id, status });
  }, []);
  const ready = modelState?.id === id && modelState.status === 'ready';
  const failed = modelState?.id === id && modelState.status === 'failed';
  const input = useRef<HTMLInputElement>(null);
  const songRun = useRef(0);
  const focusAfterPanel = useRef(false);
  const opener = useRef<HTMLElement | null>(null);
  const wasStreaming = useRef(false);
  const followCaption = useRef(true);
  const [pausedCaption, setPausedCaption] = useState(false);
  const chat = useCompanion(character, notify);
  const call = useVoiceChat(id, chat, notify);
  const sound = useSoundscape(volume, Boolean(dance || call.phase));
  const movingLocked = useCharacterStore((s) => s.moveLocked);
  const dayBlock =
    scene !== 'home'
      ? '请先切换到星灯小屋'
      : !ready
        ? '正在准备角色'
        : movingLocked
          ? '请在房间与光线里关闭锁定移动'
          : dance || call.phase || chat.pending || player.active || showChatSidebar
            ? '请先结束其他活动'
            : '';
  const session = useHouseDay(
    viewer,
    id,
    name,
    // Opening the camera (including via mobile shortcuts) must keep the day lighting and framing.
    Boolean(dayBlock || (panel && !['day', 'camera', 'album', 'more', 'quick'].includes(panel))),
    sky,
  );
  const light = lightOptions.find(
    (option) => option.id === (session.running ? dayLight(session.state.hour) : sky),
  )!;
  const spoken = useRef<HTMLDivElement>(null);
  const studio = useRef<HTMLElement>(null);
  const pointers = useStageSurface(studio);
  const speaking = useSyncExternalStore(subscribeSpeech, isSpeaking, () => false);
  const phase = call.phase || (chat.pending ? 'thinking' : speaking ? 'speaking' : 'idle');
  // Hide the old greeting while previewing footwork, but keep incoming replies visible.
  const priorLine = useRef(chat.message);
  useEffect(() => {
    if (!player.active) priorLine.current = chat.message;
  }, [chat.message, player.active]);
  const hideOldLine =
    player.active &&
    priorLine.current === chat.message &&
    !chat.pending &&
    !chat.error &&
    !call.phase &&
    !speaking &&
    !chat.unanswered;
  const touchLine =
    !chat.pending && !chat.unanswered && !chat.error && !call.phase && !speaking && touch?.text;
  const dayLine = session.state.action?.note || session.state.entries.at(-1)?.action.note;
  const subtitle =
    call.phase === 'listening' || hideOldLine
      ? ''
      : touchLine || (session.running ? dayLine : chat.message);
  useEffect(() => {
    setPreview(isPreview());
  }, []);
  useEffect(() => {
    if (panel) {
      if (
        !opener.current &&
        document.activeElement instanceof HTMLElement &&
        !document.activeElement.closest('dialog')
      )
        opener.current = document.activeElement;
      return;
    }
    const target = focusAfterPanel.current ? input.current : opener.current;
    focusAfterPanel.current = false;
    opener.current = null;
    if (target?.isConnected && !call.phase) {
      target.focus({ preventScroll: true });
      if (target === input.current)
        input.current?.setSelectionRange(input.current.value.length, input.current.value.length);
    }
  }, [panel, call.phase]);
  useEffect(() => {
    if (!seat) return;
    const timer = window.setTimeout(() => setSeat(undefined), 4000);
    return () => window.clearTimeout(timer);
  }, [seat]);
  useEffect(() => {
    songRun.current++;
    setSeat(undefined);
    setRetrySong(undefined);
    followCaption.current = true;
    setPausedCaption(false);
  }, [id, scene]);
  useEffect(() => {
    if (!ready || viewer.dancing) return;
    viewer.model?.emoteController?.gaze.setAttention(phase);
    if (viewer.model?.currentPostureId) return;
    if (phase === 'listening' || phase === 'thinking') {
      viewer.model?.emoteController?.expression.set(
        phase === 'listening' ? 'relaxed' : 'neutral',
        1.25,
      );
      viewer.wake(1400);
    }
  }, [ready, phase, viewer, transition, dance]);

  useEffect(() => {
    viewer.preview = showChatSidebar;
    return () => {
      viewer.preview = false;
    };
  }, [viewer, showChatSidebar]);

  useEffect(() => {
    if (!spoken.current) return;
    if (followCaption.current)
      spoken.current.scrollTop =
        chat.pending || wasStreaming.current ? spoken.current.scrollHeight : 0;
    wasStreaming.current = chat.streaming;
  }, [subtitle, chat.pending, chat.streaming]);
  useEffect(() => {
    if (chat.pending || call.phase === 'listening') {
      followCaption.current = true;
      setPausedCaption(false);
    }
  }, [chat.pending, call.phase]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !studio.current?.querySelector('dialog[open]')) {
        setDanceChat(false);
        setSeat(undefined);
        setImmersive(false);
        setChatSidebar(false);
      }
    };
    const changed = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener('keydown', escape);
    document.addEventListener('fullscreenchange', changed);
    viewer.onDanceEnd = () => setDance('');
    viewer.onTransition = (value: Transition) => setTransition(value);
    setFurniture(viewer.navigator?.furniture);
    viewer.onFurnitureChange = setFurniture;
    setRoom(viewer.room);
    viewer.onRoomChange = setRoom;
    viewer.onSeatOffer = (value) => setSeat(value);
    viewer.onSeatDismiss = () => setSeat(undefined);
    return () => {
      document.removeEventListener('keydown', escape);
      document.removeEventListener('fullscreenchange', changed);
      viewer.onDanceEnd = undefined;
      viewer.onTransition = undefined;
      viewer.onFurnitureChange = undefined;
      viewer.onRoomChange = undefined;
      viewer.onSeatOffer = undefined;
      viewer.onSeatDismiss = undefined;
      if (viewer.dancing) viewer.resetToIdle();
      window.clearTimeout(timer.current);
    };
  }, [viewer, setChatSidebar]);
  const fullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (studio.current?.requestFullscreen) await studio.current.requestFullscreen();
      else setImmersive(true);
    } catch {
      setImmersive(true);
    }
  };
  const photo = usePhotoCapture(
    () => {
      if (!ready || !viewer.model?.vrm) throw new Error('请等待人物加载完成');
      return takePhoto(viewer, character, session.running ? session.state.hour : undefined);
    },
    panel === 'camera',
    notify,
  );
  const playDance = useCallback(
    async (title: string, src: string, audio: string, camera?: string) => {
      if (!viewer.model?.vrm || viewer.dancing) return;
      player.stop();
      chat.stop();
      setChatSidebar(false);
      const run = ++songRun.current;
      setRetrySong(undefined);
      show(null);
      setDanceChat(false);
      setDance(title);
      try {
        await viewer.dance(src, audio, camera);
      } catch {
        if (run !== songRun.current) return;
        if (viewer.dancing) viewer.resetToIdle();
        setDance('');
        setTransition(null);
        setRetrySong([title, src, audio, camera]);
      }
    },
    [viewer, chat.stop, setChatSidebar, player.stop],
  );
  const songs = useMemo(() => songQueue(playDance), [playDance]);
  useEffect(() => songs.cancel, [songs, showChatSidebar, id, scene]);
  const beginCall = () => {
    if (chat.pending) return notify('请等待这一条回复完成');
    if (call.start()) {
      if (viewer.dancing) viewer.resetToIdle();
      show(null);
    }
  };
  const resetView = () => {
    if (viewer.model?.currentPostureId) viewer.model.clearPosture();
    viewer.portrait(viewer.dancing ? 'full' : 'chat');
    if (!viewer.navigator?.sitting && !transition) viewer.navigator?.faceDirection(0);
  };
  const hide = () => {
    if (viewer.dancing || transition) return notify('请先结束当前活动再隐藏界面');
    show(null);
    setImmersive(true);
  };
  const importVrm = async (file: File) => {
    if (importing || !libraryReady) return;
    setImporting(true);
    try {
      const partner = await viewer.importVrm(file);
      chat.stop();
      useCharacterStore.getState().addLocalCharacter(partner);
      show(null);
      setImmersive(false);
      notify(`已切换到 ${partner.name}`);
    } catch (error) {
      notify(error instanceof Error ? error.message : '导入失败，请检查模型文件');
    } finally {
      setImporting(false);
    }
  };
  const chooseVrm = () => picker.current?.click();
  const level = 1 + Math.floor(Math.sqrt(turns / 4));
  const progress = (100 * (turns - 4 * (level - 1) ** 2)) / (4 * (2 * level - 1));
  const showUI = !immersive && !showChatSidebar;
  return (
    <main
      className="starhome"
      ref={studio}
      data-empty={scene === 'empty'}
      data-moving={Boolean(transition)}
      data-phase={phase}
      data-performing={Boolean(dance)}
      onClickCapture={(e) => {
        if (panel || call.phase) return;
        const button = (e.target as HTMLElement).closest('button');
        if (button && button.closest('.sh-hud')) opener.current = button;
      }}
      onDragOverCapture={(event) => {
        if (event.dataTransfer.types.includes('Files')) event.preventDefault();
      }}
      onDropCapture={(event) => {
        const motions = Array.from(event.dataTransfer.files).filter((item) =>
          /\.vrma$/i.test(item.name),
        );
        if (motions.length) {
          event.preventDefault();
          event.stopPropagation();
          if (catalog.busy) return notify('正在导入动作，请稍候再试');
          player.setCategory('local');
          player.setQuery('');
          show('motions');
          void catalog.add(motions);
          return;
        }
        const file = event.dataTransfer.files[0];
        if (!file || !/\.vrm$/i.test(file.name)) return;
        event.preventDefault();
        event.stopPropagation();
        void importVrm(file);
      }}
    >
      <input
        ref={picker}
        type="file"
        accept=".vrm"
        hidden
        aria-label="选择 VRM 文件"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void importVrm(file);
        }}
      />
      <div
        className="sh-view"
        data-tools={showChatSidebar}
        onPointerDownCapture={(e) => {
          pointers.down(e.pointerId, e.clientX, e.clientY);
          setSeat(undefined);
        }}
        onPointerMoveCapture={(e) => pointers.move(e.pointerId, e.clientX, e.clientY)}
        onClickCapture={(e) => {
          if (pointers.blocked() || panel || !ready) e.stopPropagation();
        }}
      >
        {hydrated && libraryReady && (
          <CharacterViewer
            key={id + '-' + reload}
            onLoadState={onLoadState}
            onTouchFeedback={(feedback) => setTouch({ ...feedback, stamp: performance.now() })}
            character={character}
            interactive={interactive}
          />
        )}
        {showUI && ready && touch?.screen && (
          <span
            className="sh-tap-fx"
            key={touch.stamp}
            aria-hidden
            style={{ left: touch.screen.x * 100 + '%', top: touch.screen.y * 100 + '%' }}
          >
            {touch.part === 'crown' || touch.part === 'cheek' ? (
              <Heart size={18} fill="currentColor" />
            ) : (
              <Sparkles size={20} />
            )}
            <i />
            <i />
          </span>
        )}
      </div>
      {!ready && (
        <div className="sh-loading" role="status">
          <Sparkles size={24} />
          {failed ? (
            <>
              <span>伙伴暂时无法载入</span>
              <button type="button" onClick={() => setReload((v) => v + 1)}>
                重新加载
              </button>
              <button type="button" onClick={() => show('actors')}>
                切换伙伴
              </button>
            </>
          ) : (
            <span>正在准备{name}的房间…</span>
          )}
        </div>
      )}
      {showUI && ready && (
        <>
          <div className="sh-shade" />
          <div className="sh-hud" data-call={Boolean(call.phase)}>
            {preview && (
              <PreviewTools
                ready={!chat.pending && !call.phase && !dance}
                greet={chat.greet}
                setScenario={(mode) => {
                  chat.scenario.current = mode;
                  notify('已设置下一次模拟回复');
                }}
              />
            )}
            <header className="sh-nav">
              <button
                type="button"
                className="sh-profile"
                aria-label="切换伙伴"
                onClick={() => show('actors')}
              >
                <div className="sh-avatar">
                  <Image width={56} height={56} unoptimized src={avatar} alt="" />
                </div>
                <div className="sh-id">
                  <strong>
                    <span title={name}>{name}</span>
                    <ChevronDown size={15} />
                  </strong>
                  <div className="sh-bond">
                    <Heart size={13} fill="currentColor" />
                    <b>Lv.{level}</b>
                    <span>
                      <i style={{ width: progress + '%' }} />
                    </span>
                  </div>
                </div>
              </button>
              <button
                type="button"
                className="sh-location sh-glass"
                aria-label="房间与光线"
                onClick={() => show('environment')}
              >
                <light.Icon size={18} />
                <span>
                  {scene === 'home'
                    ? rooms[room].level + 1 + 'F · ' + rooms[room].name
                    : EMPTY_STAGE_NAME}
                </span>
                {!session.running && <Clock />}
                <ChevronDown size={13} />
              </button>
              <div className="sh-tools">
                <button
                  type="button"
                  title={voice ? '关闭朗读' : '开启朗读'}
                  aria-label={voice ? '关闭朗读' : '开启朗读'}
                  onClick={() => {
                    stopVoice();
                    configure({ voice: !voice });
                    if (!voice) {
                      if (chat.message) chat.replay(chat.message);
                      else notify('朗读已开启');
                    } else notify('朗读已关闭');
                  }}
                >
                  {voice ? <Volume2 /> : <VolumeX />}
                </button>
                <button
                  type="button"
                  className="sh-mobile sh-glass"
                  aria-label="更多功能"
                  onClick={() => show('more')}
                >
                  <MoreHorizontal />
                </button>
                <button
                  type="button"
                  className="sh-history-tool"
                  title="聊天记录"
                  aria-label="聊天记录"
                  onClick={() => show('history')}
                >
                  <History />
                </button>
                <button
                  type="button"
                  className="sh-settings-tool"
                  title="偏好设置"
                  aria-label="偏好设置"
                  onClick={() => show('settings')}
                >
                  <Settings2 />
                </button>
                <button
                  type="button"
                  className="sh-full"
                  aria-label="切换全屏"
                  title="切换全屏"
                  onClick={fullscreen}
                >
                  {full ? <Minimize /> : <Maximize />}
                </button>
              </div>
            </header>
            <nav className="sh-rail" aria-label="互动工具">
              <button
                type="button"
                className="sh-camera-lock"
                aria-label="锁定人物"
                aria-pressed={cameraLocked}
                title={cameraLocked ? '恢复自由镜头' : '锁定' + lockLabel}
                onClick={() => {
                  setCameraLocked(!cameraLocked);
                  notify(cameraLocked ? '已恢复自由镜头' : '已锁定' + lockLabel);
                }}
              >
                <span className="sh-glass">
                  <ScanFace size={22} />
                </span>
                {cameraLocked ? '已锁定' : '锁定人物'}
              </button>
              <button
                type="button"
                className="sh-focus-user"
                aria-label="看着我"
                aria-pressed={focusUser}
                title={focusUser ? '恢复自然视线' : '让她看向你'}
                onClick={() => {
                  viewer.setUserFocus(!focusUser);
                  setFocusUser(!focusUser);
                  notify(
                    focusUser
                      ? '已恢复自然视线'
                      : dance || transition
                        ? '活动结束后会看向你'
                        : '她会看向你，暂停自由走动',
                  );
                }}
              >
                <span className="sh-glass">
                  <Eye size={22} />
                </span>
                {focusUser ? '对视中' : '看着我'}
              </button>
              {tools.map(({ id: key, label, Icon }) => (
                <button type="button" key={key} onClick={() => show(key)}>
                  <span className="sh-glass">
                    <Icon size={22} />
                  </span>
                  {label}
                </button>
              ))}
              <button type="button" onClick={resetView} aria-label="复位" title="恢复镜头">
                <span className="sh-glass">
                  <RotateCcw size={20} />
                </span>
                复位
              </button>
            </nav>
            <button
              type="button"
              className="sh-ambient sh-glass"
              title="房间声音"
              aria-label="房间声音"
              aria-pressed={sound.sound !== 'silent'}
              onClick={() => show('sound')}
            >
              <span className="sh-wave">
                {[8, 15, 21, 12, 17].map((h) => (
                  <i key={h} style={{ height: h }} />
                ))}
              </span>
              <span>
                {sound.sound === 'bells' ? '八音盒' : sound.sound === 'rain' ? '细雨' : '氛围音'}
              </span>
            </button>
            {scene === 'home' &&
              !dance &&
              !call.phase &&
              !player.active &&
              (session.running || !transition) && (
                <DayBadge session={session} open={() => show('day')} />
              )}
            {session.running ? null : player.active && !transition && !dance ? (
              <div className="sh-activity sh-glass sh-motion-bar">
                <button type="button" aria-label="打开动作库" onClick={() => show('motions')}>
                  <ListMusic size={18} />
                </button>
                <span role="status">
                  {player.active.loading ? '加载中…' : player.active.clip.label}
                </span>
                {player.active.queue.length > 1 && (
                  <button type="button" aria-label="下一个动作" onClick={player.next}>
                    <SkipForward size={17} />
                  </button>
                )}
                <button type="button" className="sh-performance-stop" onClick={player.stop}>
                  <Square size={12} fill="currentColor" />
                  停止
                </button>
              </div>
            ) : (
              (transition || dance || furniture) && (
                <ActivityBar
                  dance={dance}
                  furniture={dance ? undefined : furniture}
                  transition={transition}
                  skip={() => viewer.skipTransition()}
                  cancel={() => {
                    songRun.current++;
                    if (viewer.dancing) viewer.resetToIdle();
                    else viewer.cancelTransition();
                  }}
                  stop={() => {
                    if (dance || !furniture) viewer.resetToIdle();
                    else chat.act('stand');
                  }}
                />
              )
            )}
            {seat && !transition && !dance && !call.phase && (
              <button
                type="button"
                className="sh-seat sh-glass"
                style={{
                  left: 'clamp(60px, ' + seat.x + 'px, 100% - 60px)',
                  top: Math.max(108, seat.y),
                }}
                onClick={() => {
                  seat.confirm();
                  setSeat(undefined);
                }}
              >
                {seat.label || '坐这里'}
              </button>
            )}
            <div className="sh-bottom">
              {retrySong && !call.phase && (
                <div role="alert" className="sh-recovery sh-glass">
                  舞蹈加载失败
                  <button type="button" onClick={() => void playDance(...retrySong)}>
                    <RotateCw size={15} />
                    重试
                  </button>
                  <button
                    type="button"
                    aria-label="关闭提示"
                    onClick={() => setRetrySong(undefined)}
                  >
                    <X size={17} />
                  </button>
                </div>
              )}
              {!dance && subtitle && (
                <>
                  <div
                    className="sh-subtitles"
                    data-pass-taps={interactive && Boolean(touchLine || chat.isGreeting)}
                  >
                    <div className="sh-speaker">
                      <i />
                      {name}
                      <i />
                    </div>
                    <div
                      ref={spoken}
                      className="sh-caption"
                      aria-live="polite"
                      data-pending={chat.pending}
                      onScroll={(e) => {
                        const el = e.currentTarget;
                        followCaption.current =
                          el.scrollHeight - el.clientHeight - el.scrollTop < 20;
                        setPausedCaption(!followCaption.current);
                      }}
                    >
                      {subtitle}
                    </div>
                    {pausedCaption && (
                      <button
                        type="button"
                        className="sh-jump"
                        onClick={() => {
                          if (spoken.current)
                            spoken.current.scrollTop = spoken.current.scrollHeight;
                          followCaption.current = true;
                          setPausedCaption(false);
                        }}
                      >
                        最新 ↓
                      </button>
                    )}
                    {chat.hasCue && !touchLine && !session.running && (
                      <button
                        type="button"
                        className="sh-dismiss"
                        aria-label="收起提示"
                        onClick={chat.dismissGreeting}
                      >
                        <X size={16} />
                      </button>
                    )}
                  </div>
                  {chat.unanswered && !call.phase && (
                    <button type="button" className="sh-retry sh-glass" onClick={chat.retry}>
                      重新回复
                    </button>
                  )}
                </>
              )}
              {call.phase ? (
                <div className="sh-call sh-glass">
                  <span className="sh-signal" aria-hidden>
                    <i />
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                  <div role="status">
                    <strong>
                      {call.phase === 'listening'
                        ? preview
                          ? '正在听 · 预演'
                          : '正在听'
                        : call.phase === 'thinking'
                          ? '正在想…'
                          : '正在说话'}
                    </strong>
                    <span>{call.heard || (preview ? '不会收音' : '说完自动发送')}</span>
                  </div>
                  {preview && call.phase === 'listening' && (
                    <button
                      type="button"
                      className="sh-cut"
                      onClick={() => call.simulate('今天真开心！')}
                    >
                      模拟说话
                    </button>
                  )}
                  {call.phase !== 'listening' && (
                    <button type="button" className="sh-cut" onClick={call.start}>
                      <Pause size={14} />
                      打断
                    </button>
                  )}
                  <button type="button" className="sh-end" onClick={call.end}>
                    <PhoneOff size={16} />
                    结束
                  </button>
                </div>
              ) : dance && !danceChat ? (
                <button
                  type="button"
                  className="sh-glass sh-open-chat"
                  onClick={() => {
                    setDanceChat(true);
                    requestAnimationFrame(() => input.current?.focus());
                  }}
                >
                  <MessageCircle size={18} />
                  聊天
                </button>
              ) : (
                <>
                  {dance && (
                    <button
                      type="button"
                      className="sh-glass sh-close-chat"
                      onClick={() => setDanceChat(false)}
                    >
                      收起聊天
                      <X size={14} />
                    </button>
                  )}
                  <InputBar
                    key={id}
                    inputRef={input}
                    beginCall={beginCall}
                    openTools={() => show('quick')}
                    id={id}
                    name={name}
                    pending={chat.pending}
                    send={chat.send}
                    stop={chat.stop}
                    notify={notify}
                    suggest={() => show('topics')}
                  />
                </>
              )}
            </div>
          </div>
        </>
      )}
      {immersive && (
        <button
          type="button"
          className="sh-restore sh-glass"
          onClick={() => setImmersive(false)}
          title="显示界面"
          aria-label="显示界面"
        >
          <Aperture size={18} />
        </button>
      )}
      {panel && (
        <CompanionPanels
          albumShot={albumShot}
          openAlbum={openAlbum}
          session={session}
          dayBlock={dayBlock || (!session.running && transition ? '请等待移动结束' : '')}
          player={player}
          catalog={catalog}
          room={room}
          key={panel + id}
          chooseVrm={chooseVrm}
          importing={importing}
          {...{ panel, show, character, chat, sound, notify, photo, playDance, dance }}
          beginCall={beginCall}
          resetView={resetView}
          fullscreen={fullscreen}
          focusDraft={() => {
            focusAfterPanel.current = true;
            show(null);
          }}
          notice={notice}
          tools={() => {
            if (viewer.dancing || transition) return notify('请先结束当前活动再打开舞台工具');
            show(null);
            setChatSidebar(true);
          }}
          immersive={hide}
        />
      )}
      {!panel && (importing || notice || storageIssue) && (
        <div role="status" className="sh-toast sh-glass">
          {importing ? '正在载入 VRM 模型…' : notice || '本机存储不可用，当前内容可能无法保存'}
        </div>
      )}
      {showChatSidebar && (
        <>
          <button
            type="button"
            className="sh-back"
            onClick={() => setChatSidebar(false)}
            aria-label="关闭舞台工具"
          >
            <X />
          </button>
          <StageSongs.Provider value={songs}>
            <Settings chooseVrm={chooseVrm} importing={importing} />
          </StageSongs.Provider>
        </>
      )}
    </main>
  );
}
