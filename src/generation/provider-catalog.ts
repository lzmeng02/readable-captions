import { GenerationUserError } from "./errors";

export type ProviderChatMessage = { role: "system" | "user"; content: string };
export type GenerationStreamDecoderId = "chat-completions-sse";

// "default" omits the provider's effort field so the selected model applies its own default.
export const GENERATION_REASONING_EFFORT_VALUES = [
    "default", "none", "minimal", "low", "medium", "high", "xhigh", "max",
] as const;
export type GenerationReasoningEffort = (typeof GENERATION_REASONING_EFFORT_VALUES)[number];

export type ProviderRequest = {
    url: string;
    headers: Readonly<Record<string, string>>;
    body: Record<string, unknown>;
    streamDecoder: GenerationStreamDecoderId;
};

export type GenerationProviderDefinition<Id extends string = string> = {
    id: Id;
    label: string;
    apiKeyHelpUrl: string;
    modelPlaceholder: string;
    defaultModel?: string;
    modelHelpText: string;
    reasoningEfforts: readonly GenerationReasoningEffort[];
    defaultReasoningEfforts: { overview: GenerationReasoningEffort; intensive: GenerationReasoningEffort };
    buildRequest(input: {
        apiKey: string;
        model: string;
        reasoningEffort: GenerationReasoningEffort;
        messages: readonly ProviderChatMessage[];
    }): ProviderRequest;
};

export const GENERATION_PROVIDERS = [
    {
        id: "openai",
        label: "OpenAI",
        apiKeyHelpUrl: "https://platform.openai.com/api-keys",
        modelPlaceholder: "gpt-4o-mini",
        modelHelpText: "OpenAI requires an explicit model name.",
        reasoningEfforts: GENERATION_REASONING_EFFORT_VALUES,
        defaultReasoningEfforts: { overview: "default", intensive: "default" },
        buildRequest: ({ apiKey, model, messages, reasoningEffort }) => ({
            url: "https://api.openai.com/v1/chat/completions",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
            body: {
                model,
                messages,
                stream: true,
                ...(reasoningEffort === "default" ? {} : { reasoning_effort: reasoningEffort }),
            },
            streamDecoder: "chat-completions-sse" as const,
        }),
    },
    {
        id: "deepseek",
        label: "DeepSeek",
        apiKeyHelpUrl: "https://platform.deepseek.com/api_keys",
        modelPlaceholder: "deepseek-flash",
        defaultModel: "deepseek-flash",
        modelHelpText: "Leave blank to use the DeepSeek default model.",
        reasoningEfforts: ["none", "low", "high", "max"],
        defaultReasoningEfforts: { overview: "low", intensive: "high" },
        buildRequest: ({ apiKey, model, messages, reasoningEffort }) => ({
            url: "https://api.deepseek.com/chat/completions",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
            body: {
                model,
                messages,
                stream: true,
                ...(reasoningEffort === "none"
                    ? { thinking: { type: "disabled" } }
                    : { thinking: { type: "enabled" }, reasoning_effort: reasoningEffort }),
            },
            streamDecoder: "chat-completions-sse" as const,
        }),
    },
] as const satisfies readonly GenerationProviderDefinition[];

export type GenerationProvider = (typeof GENERATION_PROVIDERS)[number]["id"];

export const GENERATION_PROVIDER_VALUES = GENERATION_PROVIDERS
    .map(({ id }) => id) as readonly GenerationProvider[];

export function isGenerationProvider(value: unknown): value is GenerationProvider {
    return typeof value === "string"
        && GENERATION_PROVIDER_VALUES.includes(value as GenerationProvider);
}

export function getGenerationProvider(
    provider: GenerationProvider,
): GenerationProviderDefinition<GenerationProvider> {
    return GENERATION_PROVIDERS.find(({ id }) => id === provider)!;
}

class MissingProviderModelError extends GenerationUserError {
    constructor(providerLabel: string) {
        super("model-missing");
        this.message = `${providerLabel} model is not set. Please configure a model in the extension options.`;
    }
}

export function resolveGenerationProviderModel(
    provider: GenerationProvider,
    configuredModel: string,
): string {
    const model = configuredModel.trim();
    if (model) return model;

    const definition = getGenerationProvider(provider);
    if (definition.defaultModel) return definition.defaultModel;

    throw new MissingProviderModelError(definition.label);
}
