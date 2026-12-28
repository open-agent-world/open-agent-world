'use client';

import { Button } from 'antd';
import { createStyles } from 'antd-style';
import React, { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { Flexbox } from 'react-layout-kit';

import GridList from '@/components/GridList';
import Header from '@/components/Header';
import { characters } from '@/constants/characters';
import { characterSelectors, useCharacterStore } from '@/store/character';

const useStyles = createStyles(({ css, token }) => ({
  container: css`
    overflow-y: auto;

    width: 100%;
    height: 100%;
    padding: 0 ${token.paddingSM}px;
  `,
}));

const CharacterList = memo(
  ({ chooseVrm, importing }: { chooseVrm: () => void; importing: boolean }) => {
    const { styles } = useStyles();
    const { t } = useTranslation('chat');

    const currentCharacterId = useCharacterStore((s) => characterSelectors.currentCharacterId(s));
    const setCurrentCharacterId = useCharacterStore((s) => s.setCurrentCharacterId);
    const localCharacters = useCharacterStore((s) => s.localCharacters);
    const partners = [...localCharacters, ...characters];

    return (
      <Flexbox className={styles.container}>
        <Header
          title={t('character.onStage')}
          extra={t('character.totalCount', { total: partners.length })}
        />
        <Button loading={importing} onClick={chooseVrm}>
          导入 VRM
        </Button>
        <GridList
          isActivated={(id) => id === currentCharacterId}
          items={partners.map((character) => ({
            avatar: character.avatar,
            id: character.id,
            name: character.name,
          }))}
          onClick={(id) => setCurrentCharacterId(id)}
        />
      </Flexbox>
    );
  },
);

export default CharacterList;
