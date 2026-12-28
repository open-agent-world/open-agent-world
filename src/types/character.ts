/**
 * 人物（角色模型）
 *
 * 内置和本机导入的模型共用展示信息，聊天记录通过 id 关联。
 */

export enum GenderEnum {
  FEMALE = 'Female',
  MALE = 'Male',
}

export interface Character {
  /** 头像 */
  avatar: string;
  /** 封面（比头像大，用于展示） */
  cover: string;
  /** 描述 */
  description?: string;
  /** 性别，决定触摸反应取哪一套 */
  gender: GenderEnum;
  /** 唯一标识，也是本地缓存/持久化的 key */
  id: string;
  /** 内置资源地址或 local-vrm: 开头的本机模型库标识 */
  modelUrl: string;
  /** 展示名称 */
  name: string;
}
