import { isPreview } from '@/libs/dialogue/preview';

let previewShort: boolean | undefined;
export function setPreviewTransition(short?: boolean) {
  previewShort = short;
}
export function reducedMotion() {
  if (previewShort !== undefined && isPreview()) return previewShort;
  return (
    typeof window !== 'undefined' &&
    !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

/** A whole trip has one result, even if skipped while an animation is still loading. */
export class Travel {
  private resolve!: (arrived: boolean) => void;
  public readonly done = new Promise<boolean>((resolve) => {
    this.resolve = resolve;
  });
  public active = true;
  public update?: (delta: number) => void;
  private release?: () => void;

  constructor(private settle: (arrived: boolean, instant: boolean) => void) {}

  public finish(arrived: boolean, instant = false) {
    if (!this.active) return;
    this.active = false;
    this.release?.();
    this.settle(arrived, instant);
    this.resolve(arrived);
  }

  /** Use the mixer's clock. A hidden tab must not skip from seated to walking. */
  public animate(seconds: number, step?: (progress: number) => void) {
    let elapsed = 0;
    return new Promise<void>((resolve) => {
      this.release = resolve;
      this.update = (delta) => {
        elapsed += delta;
        const t = Math.min(1, elapsed / seconds);
        step?.(t * t * (3 - 2 * t));
        if (t === 1) {
          this.update = this.release = undefined;
          resolve();
        }
      };
    });
  }
}
