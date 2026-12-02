import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * 画面の端（ステータスバー・ナビゲーションバー）の高さを、ネイティブ側（WindowInsets）から受け取って
 * CSS 変数にする（Android のみ、v0.9.1〜）。WebView の env(safe-area-inset-*) が 0 になる機種の対策。
 *   --nav-bar-height    下のナビゲーションバー（キーボード表示中は 0）
 *   --status-bar-height 上のステータスバー
 * CSS 側は index.css の --abc-inset-bottom / --abc-inset-top で、この値と env() と Capacitor の値の「大きいほう」を使う。
 */
interface SystemInsetsPlugin {
  get(): Promise<InsetValues>;
}
export interface InsetValues {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const SystemInsets = registerPlugin<SystemInsetsPlugin>('SystemInsets');

const px = (n: unknown) => `${Math.max(0, Math.round(Number(n) || 0))}px`;

export const applyInsets = (v: Partial<InsetValues>, root: HTMLElement = document.documentElement) => {
  root.style.setProperty('--nav-bar-height', px(v.bottom));
  root.style.setProperty('--status-bar-height', px(v.top));
};

declare global {
  interface Window {
    __abcSetInsets?: (v: Partial<InsetValues>) => void;
  }
}

/** 起動時に 1 回呼ぶ。ネイティブからの更新（向きの変更・キーボードなど）も受け取る */
export const installSystemInsets = () => {
  if (Capacitor.getPlatform() !== 'android') return;
  window.__abcSetInsets = (v) => applyInsets(v);
  const pull = () => {
    SystemInsets.get().then(applyInsets).catch(() => undefined);
  };
  pull();
  window.addEventListener('resize', pull);
  window.addEventListener('orientationchange', pull);
};
