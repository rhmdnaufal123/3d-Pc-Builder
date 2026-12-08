import { create } from 'zustand';
import type { PickInfo } from '../../engine/Engine';

export type PanelTab = 'parts' | 'details' | 'check' | 'cables' | 'rgb' | 'status' | 'bios';

interface UiState {
  tab: PanelTab;
  sheet: 'min' | 'half' | 'full';
  activeCable: string | null;
  menu: { x: number; y: number; pick: PickInfo } | null;
  quickBuild: boolean;
  savedBuilds: boolean;
}

/** Transient UI state that is not saved. */
export const useUi = create<UiState>(() => ({ tab: 'parts', sheet: 'half', activeCable: null, menu: null, quickBuild: false, savedBuilds: false }));
export const setUi = useUi.setState;
