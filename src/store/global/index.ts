import { create } from 'zustand';
import { Viewer } from '@/libs/vrmViewer/viewer';

interface StageState {
  viewer: Viewer;
  showChatSidebar: boolean;
  setChatSidebar: (open: boolean) => void;
}

export const useGlobalStore = create<StageState>((set) => ({
  viewer: new Viewer(),
  showChatSidebar: false,
  setChatSidebar: (showChatSidebar) => set({ showChatSidebar }),
}));
