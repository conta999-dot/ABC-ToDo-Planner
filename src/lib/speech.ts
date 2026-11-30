import { Capacitor, registerPlugin } from '@capacitor/core';

/**
 * 音声入力（Android のみ）。端末標準の音声認識画面を使い、認識した文字列だけを受け取る。
 * Web 版では使えない（マイクのボタンを出さない）。
 */
interface VoiceInputPlugin {
  isAvailable(): Promise<{ available: boolean }>;
  listen(options: { prompt?: string; language?: string }): Promise<{ matches: string[] }>;
}

const VoiceInput = registerPlugin<VoiceInputPlugin>('VoiceInput');

export const isVoicePlatform = () => Capacitor.getPlatform() === 'android';

/** 音声認識画面を開ける端末か（できない端末ではマイクのボタンを隠す） */
export const checkVoiceAvailable = async (): Promise<boolean> => {
  if (!isVoicePlatform()) return false;
  try {
    return (await VoiceInput.isAvailable()).available === true;
  } catch {
    return false;
  }
};

export type VoiceResult = { ok: true; text: string } | { ok: false; reason: 'canceled' | 'no_match' | 'unavailable' | 'failed'; message: string };

export const listenOnce = async (): Promise<VoiceResult> => {
  try {
    const { matches } = await VoiceInput.listen({ prompt: '話してください（例: エー3 明日 午後3時 企画書を提出）', language: 'ja-JP' });
    const text = (matches?.[0] || '').trim();
    return text ? { ok: true, text } : { ok: false, reason: 'no_match', message: '聞き取れませんでした。もう一度お試しください。' };
  } catch (error) {
    const code = (error as { code?: string } | null)?.code || '';
    if (code === 'CANCELED') return { ok: false, reason: 'canceled', message: '' };
    if (code === 'NO_MATCH') return { ok: false, reason: 'no_match', message: '聞き取れませんでした。もう一度お試しください。' };
    if (code === 'UNAVAILABLE') return { ok: false, reason: 'unavailable', message: 'この端末では音声入力を使えません。' };
    return { ok: false, reason: 'failed', message: '音声入力を開始できませんでした。' };
  }
};
