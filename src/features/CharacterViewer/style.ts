import { createStyles } from 'antd-style';

export const useStyles = createStyles(({ css }) => ({
  viewer: css`
    cursor: pointer;

    position: relative;

    width: 100%;
    height: 100%;
    min-height: 0;
  `,
  canvas: css`
    display: block;

    width: 100%;
    max-width: 100%;
    height: 100%;
    max-height: 100%;
  `,
}));
