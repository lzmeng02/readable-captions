import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS, mergeSettings } from "../../../src/settings/defaults";

describe("AI generation opt-in", () => {
    it.each([undefined, null, {}, { generationEnabled: "true" }, { summaryEnabled: 1 }])(
        "disables generation when no explicit saved choice exists: %j",
        (stored) => {
            expect(DEFAULT_SETTINGS.generationEnabled).toBe(false);
            expect(mergeSettings(stored).generationEnabled).toBe(false);
        },
    );

    it.each([
        [{ generationEnabled: true }, true],
        [{ generationEnabled: false }, false],
        [{ summaryEnabled: true }, true],
        [{ summaryEnabled: false }, false],
        [{ generationEnabled: false, summaryEnabled: true }, false],
        [{ generationEnabled: true, summaryEnabled: false }, true],
    ])("preserves an explicit current or legacy choice: %j", (stored, enabled) => {
        const settings = mergeSettings(stored);
        expect(settings.generationEnabled).toBe(enabled);
        expect(mergeSettings(settings).generationEnabled).toBe(enabled);
    });
});

describe("provider settings normalization", () => {
    it("creates an isolated empty profile for every provider", () => {
        expect(DEFAULT_SETTINGS).toMatchObject({
            generationProvider: "deepseek",
            generationProviderSettings: {
                openai: { apiKey: "", models: { overview: "", intensive: "" } },
                deepseek: { apiKey: "", models: { overview: "", intensive: "" } },
            },
        });
    });

    it("migrates current globals only into the selected provider and trims them", () => {
        const value = mergeSettings({
            generationProvider: "deepseek",
            generationApiKey: "  ds-test-key  ",
            generationModels: { overview: "  ds-overview  ", intensive: "  ds-intensive  " },
            generationAccessMode: "webapp",
        });

        expect(value).toMatchObject({
            generationProvider: "deepseek",
            generationProviderSettings: {
                openai: { apiKey: "", models: { overview: "", intensive: "" } },
                deepseek: {
                    apiKey: "ds-test-key",
                    models: { overview: "ds-overview", intensive: "ds-intensive" },
                },
            },
        });
        expect(value).not.toHaveProperty("generationApiKey");
        expect(value).not.toHaveProperty("generationModels");
        expect(value).not.toHaveProperty("generationAccessMode");
    });

    it("migrates summary fields only into the valid legacy provider", () => {
        expect(mergeSettings({
            generationProvider: "invalid",
            summaryProvider: "openai",
            summaryApiKey: "  oa-test-key  ",
            summaryModel: "  gpt-test  ",
            summaryAccessMode: "webapp",
        })).toMatchObject({
            generationProvider: "openai",
            generationProviderSettings: {
                openai: {
                    apiKey: "oa-test-key",
                    models: { overview: "gpt-test", intensive: "gpt-test" },
                },
                deepseek: { apiKey: "", models: { overview: "", intensive: "" } },
            },
        });
    });

    it("does not resurrect obsolete credentials when the new schema is present", () => {
        const value = mergeSettings({
            generationProvider: "openai",
            generationProviderSettings: {
                openai: { apiKey: "", models: { overview: "", intensive: "" } },
            },
            generationApiKey: "obsolete-test-key",
            summaryApiKey: "older-test-key",
        });
        expect((value as any).generationProviderSettings?.openai?.apiKey).toBe("");
    });

    it("preserves prompt content while normalizing keys and models", () => {
        const value = mergeSettings({
            generationProvider: "openai",
            generationProviderSettings: {
                openai: { apiKey: "  oa-test-key  ", models: { overview: "  gpt-test  " } },
            },
            generationPromptTemplates: { overview: "  keep prompt spacing  ", intensive: "" },
        });
        expect((value as any).generationProviderSettings?.openai).toEqual({
            apiKey: "oa-test-key",
            models: { overview: "gpt-test", intensive: "" },
            reasoningEfforts: { overview: "default", intensive: "default" },
        });
        expect(value.generationPromptTemplates.overview).toBe("  keep prompt spacing  ");
    });

    it("keeps each provider's valid reasoning efforts and falls back to its default otherwise", () => {
        const value = mergeSettings({
            generationProviderSettings: {
                deepseek: { reasoningEfforts: { overview: "none", intensive: "medium" } },
                openai: { reasoningEfforts: { overview: "xhigh", intensive: "ultra" } },
            },
        });
        expect(value.generationProviderSettings.deepseek.reasoningEfforts)
            .toEqual({ overview: "none", intensive: "high" });
        expect(value.generationProviderSettings.openai.reasoningEfforts)
            .toEqual({ overview: "xhigh", intensive: "default" });
        expect(mergeSettings({ generationProviderSettings: { deepseek: { reasoningEfforts: "max" } } })
            .generationProviderSettings.deepseek.reasoningEfforts)
            .toEqual({ overview: "low", intensive: "high" });
        expect(DEFAULT_SETTINGS.generationProviderSettings.openai.reasoningEfforts)
            .toEqual({ overview: "default", intensive: "default" });
        expect(mergeSettings({ generationApiKey: "legacy-test-key" }).generationProviderSettings.deepseek)
            .toEqual({ apiKey: "legacy-test-key", models: { overview: "", intensive: "" }, reasoningEfforts: { overview: "low", intensive: "high" } });
    });
});
