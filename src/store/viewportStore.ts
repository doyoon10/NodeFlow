import { create } from 'zustand';

export type ViewportCommand =
  | 'zoom-in'
  | 'zoom-out'
  | 'reset'
  | 'center-root'
  | 'collapse-all'
  | 'expand-all';

interface ViewportStore {
  zoom: number;
  panX: number;
  panY: number;
  /** Canvas가 처리하고 나면 clearCommand()로 비움. */
  pendingCommand: ViewportCommand | null;
  setViewport: (zoom: number, panX: number, panY: number) => void;
  requestCommand: (command: ViewportCommand) => void;
  clearCommand: () => void;
}

export const useViewportStore = create<ViewportStore>((set) => ({
  zoom: 1,
  panX: 0,
  panY: 0,
  pendingCommand: null,
  setViewport: (zoom, panX, panY) => set({ zoom, panX, panY }),
  requestCommand: (command) => set({ pendingCommand: command }),
  clearCommand: () => set({ pendingCommand: null }),
}));
