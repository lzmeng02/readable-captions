export const GENERATION_ERROR_MESSAGES = {
    "invalid-request": "Invalid generation request.",
    "settings-unavailable": "Extension settings are unavailable. Please try again.",
    "generation-disabled": "Generation is disabled in the extension settings.",
    "api-key-missing": "API Key is not set. Please configure it in the extension options.",
    "model-missing": "A model is not set for the selected provider. Please configure it in the extension options.",
    "provider-unavailable": "Could not reach the generation provider. Check your connection and try again.",
    "provider-auth-failed": "The provider did not accept the API Key. Check the key for the selected provider in the extension options.",
    "provider-quota": "The provider refused the request because of balance or rate limits. Check your provider account and try again later.",
    "provider-bad-request": "The provider did not accept the request. Check the model name and reasoning effort in the extension options.",
    "provider-rejected": "The generation provider rejected the request. Check your provider settings and try again.",
    "output-truncated": "The model reached its output limit before finishing. Try a model with a larger output limit, or a shorter video.",
    "provider-response-invalid": "The generation provider returned an invalid response. Please try again.",
    "generation-failed": "Generation failed. Please try again.",
    "runtime-unavailable": "Extension runtime is unavailable. Reload the extension and try again.",
    "runtime-invalidated": "Extension context was invalidated. Reload this page and try again.",
    "service-disconnected": "Generation service disconnected before completion.",
} as const;

export type GenerationErrorCode = keyof typeof GENERATION_ERROR_MESSAGES;
export type GenerationErrorLanguage = "zh" | "en";

const GENERATION_ERROR_MESSAGES_ZH: Record<GenerationErrorCode, string> = {
    "invalid-request": "生成请求无效。",
    "settings-unavailable": "扩展设置暂时不可用，请重试。",
    "generation-disabled": "AI 生成已在扩展设置中关闭。",
    "api-key-missing": "尚未填写 API Key，请在扩展设置中配置。",
    "model-missing": "所选服务商尚未填写模型，请在扩展设置中配置。",
    "provider-unavailable": "无法连接服务商，请检查网络后重试。",
    "provider-auth-failed": "服务商没有接受这个 API Key，请在扩展设置中检查所选服务商的 Key。",
    "provider-quota": "服务商因余额或频率限制拒绝了请求，请检查服务商账户后稍后再试。",
    "provider-bad-request": "服务商没有接受这次请求，请在扩展设置中检查模型名称和思考深度。",
    "provider-rejected": "服务商拒绝了请求，请检查服务商设置后重试。",
    "output-truncated": "模型在写完之前达到了输出上限。可以换用输出上限更大的模型，或选择更短的视频。",
    "provider-response-invalid": "服务商返回了无效的响应，请重试。",
    "generation-failed": "生成失败，请重试。",
    "runtime-unavailable": "扩展运行环境不可用，请重新加载扩展后重试。",
    "runtime-invalidated": "扩展已更新或重新加载，请刷新此页面后重试。",
    "service-disconnected": "生成服务在完成前断开了连接。",
};

export class GenerationUserError extends Error {
    readonly code: GenerationErrorCode;

    constructor(code: GenerationErrorCode) {
        super(GENERATION_ERROR_MESSAGES[code]);
        this.name = "GenerationUserError";
        this.code = code;
    }
}

export function isGenerationErrorCode(value: unknown): value is GenerationErrorCode {
    return typeof value === "string" && Object.hasOwn(GENERATION_ERROR_MESSAGES, value);
}

export function toGenerationErrorCode(
    value: unknown,
    fallback: GenerationErrorCode = "generation-failed",
): GenerationErrorCode {
    return value instanceof GenerationUserError ? value.code : fallback;
}

export function getSafeGenerationErrorMessage(
    value: unknown,
    language: GenerationErrorLanguage = "en",
): string {
    const code = toGenerationErrorCode(value);
    return language === "zh" ? GENERATION_ERROR_MESSAGES_ZH[code] : GENERATION_ERROR_MESSAGES[code];
}
