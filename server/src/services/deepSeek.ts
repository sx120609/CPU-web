export const DEEPSEEK_MODEL = "deepseek-flash";
export const DEEPSEEK_CHAT_URL = "https://api.deepseek.com/chat/completions";
export const DEEPSEEK_ASR_URL = "https://api.deepseek.com/v1/tools/asr";
export const DEEPSEEK_MODELS_URL = "https://api.deepseek.com/models";

// Accept old official base URLs when reading settings. Never relabel a relay
// or forward a credential belonging to another vendor to DeepSeek.
export function isDeepSeekService(provider: string, apiUrl: string) {
  return provider.trim().toLowerCase() === "deepseek"
    && /^https:\/\/api\.deepseek\.com(?:\/v1)?(?:\/(?:chat\/completions|responses))?\/?$/iu.test(apiUrl.trim());
}

// Shared by site settings and per-request personal route overrides.
let enabled = false;
export function isDeepSeekOnlyEnabled() { return enabled; }
export function updateDeepSeekModeCache(value: boolean) { enabled = value; }

export class DeepSeekRefusal extends Error {
  constructor() {
    super("内容未通过安全检查，请调整后再试。");
  }
}

export function isDeepSeekRefusal(payload: any): boolean {
  return payload?.incomplete_details?.reason === "content_filter"
    || (Array.isArray(payload?.choices) && payload.choices.some((item: any) =>
      item?.finish_reason === "content_filter" || Boolean(item?.message?.refusal)));
}
