import { useStyles } from './style';

export default function Background() {
  const { styles } = useStyles();
  return <div className={styles.glow} />;
}
