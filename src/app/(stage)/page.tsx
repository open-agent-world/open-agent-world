'use client';

import dynamic from 'next/dynamic';
import React, { memo } from 'react';
import { Center, Flexbox } from 'react-layout-kit';
import { Spin } from 'antd';

const Stage = dynamic(() => import('@/features/Stage'), {
  ssr: false,
  loading: () => (
    <Center style={{ height: '100%', width: '100%' }}>
      <Spin />
    </Center>
  ),
});

const StagePage = () => {
  return (
    <Flexbox flex={1} height={'100%'} width={'100%'} horizontal>
      <Stage />
    </Flexbox>
  );
};

export default memo(StagePage);
