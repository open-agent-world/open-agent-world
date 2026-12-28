import localforage from 'localforage';

const world = localforage.createInstance({ name: 'open-agent-world' });
const legacy = localforage.createInstance({ name: 'LobeVidol' });
const previous: Record<string, string> = {
  character: 'vidol-stage-character-storage',
  dialogue: 'vidol-stage-dialogue-storage',
  dance: 'vidol-chat-dance-storage',
  touch: 'vidol-chat-config-storage',
};

// Read old saves only when the new slot is empty. Never import provider credentials.
export const worldStorage = {
  async getItem(key: string) {
    const current = await world.getItem<string>(key);
    if (current !== null || !Object.hasOwn(previous, key))
      return current === 'null' ? null : current;
    const oldKey = previous[key];
    const raw = (await legacy.getItem<string>(oldKey)) ?? localStorage.getItem(oldKey);
    if (!raw || key !== 'touch') return raw;
    try {
      const touch = JSON.parse(raw)?.state?.config?.touch;
      return touch ? JSON.stringify({ state: { touch }, version: 0 }) : null;
    } catch {
      return null;
    }
  },
  async setItem(key: string, value: string) {
    await world.setItem(key, value);
  },
  async removeItem(key: string) {
    await world.setItem(key, 'null');
  },
};

export const cacheStorage = localforage.createInstance({ name: 'Cache' });
