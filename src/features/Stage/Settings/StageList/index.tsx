import { Button } from 'antd';
import { createStyles } from 'antd-style';
import classNames from 'classnames';
import { Grid3X3, Home } from 'lucide-react';
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Flexbox } from 'react-layout-kit';

import Header from '@/components/Header';
import { EMPTY_STAGE_NAME } from '@/constants/stage';
import { HOME } from '@/libs/environment/homePlan';
import { useDialogueStore } from '@/store/dialogue';
import { useGlobalStore } from '@/store/global';

const useStyles = createStyles(({ css, token }) => ({
  container: css`
    overflow-y: auto;
    width: 100%;
    height: 100%;
    padding: 0 ${token.paddingSM}px;

    background-color: rgba(255, 255, 255, 2%);
    border-radius: ${token.borderRadius}px;
  `,
}));

interface StageListProps {
  className?: string;
  style?: React.CSSProperties;
}

const StageList = ({ className, style }: StageListProps) => {
  const { t } = useTranslation('chat');
  const { styles } = useStyles();
  const viewer = useGlobalStore((s) => s.viewer);
  const { scene, configure } = useDialogueStore();

  return (
    <Flexbox className={classNames(className, styles.container)} style={style}>
      <Header title={t('stage.stageList')} extra={t('stage.totalCount', { total: 2 })} />
      <Button
        block
        type={scene === 'home' ? 'primary' : 'default'}
        icon={<Home size={16} />}
        onClick={() => configure({ scene: 'home' })}
      >
        {HOME}
      </Button>
      <Button
        block
        style={{ marginTop: 10 }}
        type={scene === 'empty' ? 'primary' : 'default'}
        icon={<Grid3X3 size={16} />}
        onClick={() => {
          if (scene === 'empty') viewer.unloadEnvironment();
          configure({ scene: 'empty' });
        }}
      >
        {EMPTY_STAGE_NAME}
      </Button>
    </Flexbox>
  );
};

export default StageList;
