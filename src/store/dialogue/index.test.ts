import { describe, expect, it } from 'vitest';

import { addLine, blankJournal, useDialogueStore } from './index';

describe('companion journals', () => {
  it('keeps existing lock and journal preferences when adding custom distance', async () => {
    const migrate = useDialogueStore.persist.getOptions().migrate!;
    const journals = { a: blankJournal };
    expect(await migrate({ fullBodyLock: true, journals }, 1)).toMatchObject({
      lockMode: 'full',
      lockDistance: 25,
      journals,
    });
    expect(await migrate({ journals }, 1)).toMatchObject({ lockMode: 'half' });
  });
  it('keeps each character’s notes, conversations and drafts separate', () => {
    const store = useDialogueStore.getState();
    store.patch('a', { draft: '第一条' });
    store.patch('b', { draft: '另一条' });
    store.append('a', 'user', '我叫小松');
    store.append('a', 'assistant', '你好呀。');
    const { a, b } = useDialogueStore.getState().journals;
    expect(a.notes).toEqual(['我叫小松']);
    expect(a.draft).toBe('');
    expect(a.turns).toBe(1);
    expect(b).toEqual({ ...blankJournal, draft: '另一条' });
  });
  it('keeps unsent typing while a hands-free message is appended', () => {
    const store = useDialogueStore.getState();
    store.patch('call', { draft: '还没写完' });
    store.append('call', 'user', '你在吗', true);
    store.append('call', 'assistant', '我在听');
    expect(useDialogueStore.getState().journals.call.draft).toBe('还没写完');
  });
  it('preserves full memory and respects opt-out', () => {
    const notes = Array.from({ length: 16 }, (_, i) => String(i));
    expect(addLine({ ...blankJournal, notes }, 'user', '我喜欢猫').notes).toEqual(notes);
    expect(addLine({ ...blankJournal, remember: false }, 'user', '我喜欢猫').notes).toEqual([]);
  });
  it('retains the latest 300 messages without losing the relationship counter', () => {
    let journal = blankJournal;
    for (let i = 0; i <= 300; i++) journal = addLine(journal, 'assistant', String(i));
    expect(journal.lines).toHaveLength(300);
    expect(journal.lines[0].text).toBe('1');
    expect(journal.turns).toBe(301);
  });
});
