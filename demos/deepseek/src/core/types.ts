export type VesperMode = 'day' | 'night' | 'auto';
export type QualityMode = 'auto' | 'high' | 'low';

export interface TreeScreen {
  visible: boolean;
  x: number;
  y: number;
}

export interface UiState {
  time: number;
  phase: string;
  mode: VesperMode;
  autoCycle: boolean;
  quality: QualityMode;
  fps: number;
  entered: boolean;
  treeHover: boolean;
  treeScreen: TreeScreen;
  ready: boolean;
}
