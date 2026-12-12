import type { AiSettings } from '@/types/health';

const AI_SECRETS_KEY = 'forma_ai_secrets_v1';

export const DEFAULT_AI_SETTINGS: AiSettings = {
  provider: 'none',
  baseUrl: '',
  apiKey: '',
  model: '',
  customHeadersJson: '',
};

export function loadAiSettings(): AiSettings {
  if (typeof window === 'undefined') return DEFAULT_AI_SETTINGS;
  try {
    const raw = window.localStorage.getItem(AI_SECRETS_KEY);
    if (!raw) return DEFAULT_AI_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AiSettings>;
    return {
      provider: parsed.provider ?? 'none',
      baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl : '',
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      model: typeof parsed.model === 'string' ? parsed.model : '',
      customHeadersJson: typeof parsed.customHeadersJson === 'string' ? parsed.customHeadersJson : '',
    };
  } catch {
    return DEFAULT_AI_SETTINGS;
  }
}

export function saveAiSettings(settings: AiSettings): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(AI_SECRETS_KEY, JSON.stringify(settings));
}

export function clearAiSettings(): void {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(AI_SECRETS_KEY);
}
