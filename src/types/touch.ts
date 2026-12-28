import { VRMExpressionPresetName } from '@pixiv/three-vrm';

import { MotionPresetName } from '@/libs/emoteController/motionPresetMap';


/**
 * 表情类型
 */
export type ExpressionType = VRMExpressionPresetName;

/**
 * 触摸区域枚举
 *
 * 触点与原有设置组的对应关系见 `areaByPart`：
 * - head：头/颈/眼/下颌（头还有独立的点击盒）
 * - chest：胸（含 upperChest）——「上半身」
 * - belly：spine + hips 之间的肚子（spine 落这里）
 * - arm：上臂/前臂/手——「手和手臂」
 * - leg：大腿/小腿
 * - foot：脚掌/脚趾
 * - buttocks：hips
 */
export enum TouchAreaEnum {
  Arm = 'arm',
  Belly = 'belly',
  Buttocks = 'buttocks',
  Chest = 'chest',
  Foot = 'foot',
  Head = 'head',
  Leg = 'leg',
}

/**
 * 触摸动作接口
 */
export interface TouchAction {
  /**
   * 动作库片段 id（如 `nod` 或本机导入的 VRMA 片段）。
   *
   * 和 `motion` 二选一：给了 `clipId` 就直接播这个片段，不再走预设映射。
   */
  clipId?: string;
  /** 片段本身是否循环（循环片段播几秒后由世界那套收回待机） */
  clipLoop?: boolean;
  /**
   * 表情
   */
  expression: ExpressionType;
  /**
   * 动作（旧预设，17 个）
   */
  motion?: MotionPresetName;
  /**
   * 文本
   */
  text: string;
}

/**
 * 触摸动作配置接口
 */
export interface TouchActionConfig {
  enable?: boolean;
  [TouchAreaEnum.Head]: TouchAction[];
  [TouchAreaEnum.Arm]: TouchAction[];
  [TouchAreaEnum.Leg]: TouchAction[];
  [TouchAreaEnum.Foot]: TouchAction[];
  [TouchAreaEnum.Chest]: TouchAction[];
  [TouchAreaEnum.Belly]: TouchAction[];
  [TouchAreaEnum.Buttocks]: TouchAction[];
}

/**
 * 剧本类型
 */
export type Screenplay = {
  /**
   * 表情
   */
  expression: ExpressionType;
  /**
   * 动作（可选）
   */
  motion?: MotionPresetName;
};
