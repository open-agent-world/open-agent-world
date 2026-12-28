import { PropsWithChildren } from 'react';
import { Flexbox } from 'react-layout-kit';

const AppLayout = ({ children }: PropsWithChildren) => (
  <Flexbox height="100%" width="100%" horizontal>
    <Flexbox flex={1} height="100%" width="100%">{children}</Flexbox>
  </Flexbox>
);
export default AppLayout;
