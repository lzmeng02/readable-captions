import type { ExtensionSettings, PublicExtensionSettings } from "./types";
import {
    COPY_FORMAT_VALUES,
    DEFAULT_TAB_VALUES,
    DOWNLOAD_FORMAT_VALUES,
} from "./types";

// Shared by the content script and the background worker. Keep this module free of
// settings defaults and the provider catalog so neither is bundled into the content script.
export const PUBLIC_SETTINGS_PORT = "readable-captions-public-settings";
export const OPEN_OPTIONS_MESSAGE = "readable-captions-open-options";

export type PublicSettingsPortMessage =
    | {
        type: "settings";
        settings: PublicExtensionSettings;
    }
    | {
        type: "error";
        message: string;
    };

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

export function isPublicSettingsPortMessage(message: unknown): message is PublicSettingsPortMessage {
    if (!isRecord(message) || typeof message.type !== "string") {
        return false;
    }

    if (message.type === "error") {
        return typeof message.message === "string";
    }

    if (message.type !== "settings" || !isRecord(message.settings)) {
        return false;
    }

    const settings = message.settings;
    return typeof settings.defaultTab === "string"
        && DEFAULT_TAB_VALUES.includes(settings.defaultTab as ExtensionSettings["defaultTab"])
        && typeof settings.generationEnabled === "boolean"
        && typeof settings.copyFormat === "string"
        && COPY_FORMAT_VALUES.includes(settings.copyFormat as ExtensionSettings["copyFormat"])
        && typeof settings.downloadFormat === "string"
        && DOWNLOAD_FORMAT_VALUES.includes(settings.downloadFormat as ExtensionSettings["downloadFormat"])
        && typeof settings.generationSettingsKey === "string";
}
