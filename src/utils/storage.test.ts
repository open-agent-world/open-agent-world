import localforage from 'localforage';
import { beforeEach, expect, it } from 'vitest';

import { worldStorage } from './storage';

const legacy = localforage.createInstance({ name: 'LobeVidol' });
const world = localforage.createInstance({ name: 'open-agent-world' });

beforeEach(async () => {
  localStorage.clear();
  await Promise.all([legacy.clear(), world.clear()]);
});

it('retains existing character, atmosphere, journal and dance selections without modifying old saves', async () => {
  for (const [key, oldKey, state] of [
    ['character', 'vidol-stage-character-storage', { currentCharacterId: 'local-vrm:example' }],
    ['dialogue', 'vidol-stage-dialogue-storage', { atmosphereMotion: 'on', journals: { a: {} } }],
    ['dance', 'vidol-chat-dance-storage', { danceList: [] }],
  ] as const) {
    const value = JSON.stringify({ state, version: 1 });
    await legacy.setItem(oldKey, value);
    expect(await worldStorage.getItem(key)).toBe(value);
    await worldStorage.setItem(key, 'new');
    expect(await worldStorage.getItem(key)).toBe('new');
    await worldStorage.removeItem(key);
    expect(await worldStorage.getItem(key)).toBeNull();
    expect(await legacy.getItem(oldKey)).toBe(value);
  }
});

it('imports only touch bindings from the old settings record', async () => {
  const touch = { Female: { head: [{ text: '你好' }] } };
  const config = { touch, languageModel: { apiKey: 'test-only' }, theme: 'old' };
  localStorage.setItem('vidol-chat-config-storage', JSON.stringify({ state: { config } }));
  expect(JSON.parse((await worldStorage.getItem('touch'))!)).toEqual({
    state: { touch },
    version: 0,
  });
  expect(await worldStorage.getItem('settings')).toBeNull();
});
