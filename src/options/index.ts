// src/options/index.ts
import { LitElement, css, html } from "lit";
import { customElement, state } from "lit/decorators.js";
import { keyed } from "lit/directives/keyed.js";
import { live } from "lit/directives/live.js";
import { sharedTheme } from "../ui/theme";
import { GENERATION_PROVIDERS, getGenerationProvider } from "../generation/provider-catalog";
import { DEFAULT_SETTINGS, mergeSettings } from "../settings/defaults";
import {
    createSettingsWriteRevision,
    getSettings,
    saveSettings,
    watchSettings,
    type SettingsWatchMetadata,
} from "../settings/storage";
import type {
    ExtensionSettings,
    GenerationModels,
    GenerationProvider,
    GenerationReasoningEffort,
    GenerationReasoningEfforts,
} from "../settings/types";

const REASONING_EFFORT_LABELS: Record<GenerationReasoningEffort, string> = {
    default: "模型默认",
    none: "关闭（最快）",
    minimal: "极低",
    low: "低",
    medium: "中",
    high: "高",
    xhigh: "很高",
    max: "最高（最慢）",
};

type TabId = "general" | "generation" | "export" | "about";
type OptionsPhase = "loading" | "ready" | "saving" | "error";
type ExternalConflict = { settings: ExtensionSettings; sequence: number };
type PendingSave = { revision: string; ownWatchSequence: number | null };
const MAX_RETAINED_SAVE_ACKNOWLEDGEMENTS = 8;

@customElement("rc-options-app")
export class ReadableCaptionsOptionsApp extends LitElement {
    static styles = [sharedTheme, css`
        :host {
            display: block;
            min-height: 100vh;
            background: var(--rc-surface-muted);
            color: var(--rc-text);
            font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Helvetica, Arial, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
            --primary: var(--rc-accent);
            --primary-hover: var(--rc-accent-strong);
            --primary-bg: var(--rc-accent-soft);
            --border: var(--rc-line);
            --bg-card: var(--rc-surface);
            --bg-input: var(--rc-surface-muted);
            --text-primary: var(--rc-text);
            --text-secondary: var(--rc-muted);
            --text-hint: var(--rc-muted);
            --success: #287c47;
            --error: #c73535;
            --warning: #9b6400;
        }

        * { box-sizing: border-box; }
        button, input, select, textarea { font: inherit; }
        button:disabled { cursor: not-allowed; }
        button:focus-visible, a:focus-visible, summary:focus-visible {
            outline: 2px solid var(--primary-hover);
            outline-offset: 3px;
        }

        /* ===== Header ===== */
        .header {
            background: rgba(255, 255, 255, 0.92);
            backdrop-filter: blur(8px);
            min-height: 60px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 12px 32px;
            border-bottom: 1px solid var(--border);
            position: sticky;
            top: 0;
            z-index: 10;
        }

        .header-left {
            display: flex;
            align-items: center;
            gap: 12px;
        }

        .header-logo {
            width: 32px;
            height: 32px;
            display: block;
        }

        .header h1 {
            margin: 0;
            font-size: 16px;
            font-weight: 600;
            color: var(--text-primary);
        }

        .header-version {
            font-size: 12px;
            color: var(--text-hint);
            background: var(--bg-input);
            padding: 2px 8px;
            border-radius: 10px;
        }

        /* ===== Layout ===== */
        .container {
            max-width: 1040px;
            margin: 28px auto 48px;
            display: flex;
            gap: 20px;
            padding: 0 24px;
        }

        /* ===== Sidebar ===== */
        .sidebar {
            width: 184px;
            flex-shrink: 0;
            background: var(--bg-card);
            border-radius: 12px;
            padding: 6px;
            border: 1px solid var(--border);
            box-shadow: 0 1px 2px rgba(24, 25, 28, 0.03);
            align-self: flex-start;
            position: sticky;
            top: 88px;
        }

        .nav-item {
            display: flex;
            width: 100%;
            align-items: center;
            gap: 10px;
            padding: 10px 12px;
            font-size: 14px;
            color: var(--text-secondary);
            cursor: pointer;
            transition: background 0.15s, color 0.15s;
            border: 0;
            border-radius: 8px;
            background: transparent;
            text-align: left;
            user-select: none;
        }

        .nav-item:hover {
            background: var(--bg-input);
            color: var(--primary-hover);
        }

        .nav-item.active {
            color: var(--primary-hover);
            font-weight: 600;
            background: var(--primary-bg);
        }

        .nav-icon {
            width: 17px;
            height: 17px;
            flex-shrink: 0;
        }

        /* ===== Content ===== */
        .content {
            flex: 1;
            min-width: 0;
            align-self: flex-start;
            background: var(--bg-card);
            border-radius: 12px;
            border: 1px solid var(--border);
            box-shadow: 0 1px 3px rgba(24, 25, 28, 0.04);
            padding: 28px;
        }

        .section-header {
            display: flex;
            align-items: center;
            gap: 10px;
            flex-wrap: wrap;
            margin-bottom: 6px;
        }

        .section-title {
            font-size: 18px;
            font-weight: 600;
            margin: 0 0 6px 0;
            color: var(--text-primary);
        }

        .section-header .section-title {
            margin: 0;
        }

        .ai-state-pill {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            font-size: 12px;
            font-weight: 500;
            padding: 2px 9px;
            border-radius: 999px;
            background: var(--bg-input);
            color: var(--text-secondary);
            border: 1px solid var(--border);
        }

        .ai-state-pill.enabled {
            background: #eaf7ee;
            color: var(--success);
            border-color: #cdebd6;
        }

        .section-desc {
            font-size: 13px;
            color: var(--text-hint);
            margin: 0 0 22px 0;
            line-height: 1.6;
        }

        /* ===== Form ===== */
        .settings-fieldset {
            min-width: 0;
            margin: 0;
            padding: 0;
            border: 0;
        }

        .lifecycle-state {
            margin-bottom: 24px;
            color: var(--text-secondary);
            font-size: 14px;
            line-height: 1.5;
        }

        .lifecycle-state p {
            margin: 0 0 12px;
        }

        .form-group {
            margin-bottom: 20px;
            min-width: 0;
        }
        .form-group:last-child { margin-bottom: 0; }

        .settings-group {
            margin: 20px 0 0;
            padding: 20px;
            border: 1px solid var(--border);
            border-radius: 10px;
            transition: opacity 0.2s ease;
        }
        .settings-group.ai-inactive {
            opacity: 0.78;
        }
        .settings-group.ai-inactive:hover,
        .settings-group.ai-inactive:focus-within {
            opacity: 1;
        }
        .group-title {
            margin: 0 0 16px;
            font-size: 14px;
            font-weight: 600;
            color: var(--text-primary);
        }
        .group-desc { margin: -8px 0 16px; }
        .models-grid {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 16px;
        }
        .models-grid .form-group { margin-bottom: 0; }
        .reasoning-grid { margin-top: 20px; }
        .credential-status {
            font-size: 11.5px;
            font-weight: 500;
            padding: 2px 8px;
            border-radius: 999px;
            background: #fff6e5;
            color: var(--warning);
        }
        .credential-status.configured {
            background: #eaf7ee;
            color: var(--success);
        }

        .form-group label {
            display: block;
            font-size: 14px;
            font-weight: 500;
            margin-bottom: 6px;
            color: var(--text-primary);
        }

        .form-label-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 6px;
        }

        .form-label-row label {
            margin-bottom: 0;
        }

        .form-control {
            width: 100%;
            padding: 9px 12px;
            font-size: 14px;
            font-family: inherit;
            color: var(--text-primary);
            background: var(--bg-input);
            border: 1px solid var(--border);
            border-radius: 6px;
            transition: all 0.2s;
        }

        .form-control:hover {
            border-color: #c9ccd0;
        }

        .form-control:focus {
            border-color: var(--primary);
            background: var(--bg-card);
            outline: none;
            box-shadow: 0 0 0 2px rgba(0, 174, 236, 0.12);
        }

        select.form-control {
            appearance: none;
            background-image: url("data:image/svg+xml;charset=UTF-8,%3csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%239499a0' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3e%3cpolyline points='6 9 12 15 18 9'%3e%3c/polyline%3e%3c/svg%3e");
            background-repeat: no-repeat;
            background-position: right 10px center;
            background-size: 16px;
            padding-right: 34px;
            cursor: pointer;
        }

        textarea.form-control {
            resize: vertical;
            min-height: 80px;
            line-height: 1.7;
        }

        .hint {
            margin: 6px 0 0;
            font-size: 12px;
            color: var(--text-hint);
            line-height: 1.5;
        }

        .hint a {
            color: var(--primary);
            text-decoration: none;
        }
        .hint a:hover { text-decoration: underline; }

        .generation-disclosure {
            margin: 12px 0 0;
            padding: 12px 14px;
            background: #f8f9fb;
            border: 1px solid #eceef0;
            border-radius: 8px;
            font-size: 12.5px;
            line-height: 1.6;
            color: var(--text-secondary);
        }

        .generation-disclosure p { margin: 0 0 6px; }
        .generation-disclosure p:last-child { margin-bottom: 0; }
        .generation-disclosure a { color: var(--primary-hover); }
        .generation-disclosure details { margin-top: 8px; }
        .generation-disclosure summary {
            width: fit-content;
            color: var(--primary-hover);
            font-weight: 500;
            cursor: pointer;
        }
        .generation-disclosure details[open] summary { margin-bottom: 8px; }

        /* ===== Toggle Switch ===== */
        .toggle-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 14px 16px;
            border: 1px solid var(--border);
            border-radius: 10px;
            background: var(--bg-card);
            transition: border-color 0.2s ease, background-color 0.2s ease;
        }

        .toggle-row.enabled {
            border-color: rgba(0, 174, 236, 0.35);
            background: #fafdff;
        }

        .toggle-info {
            flex: 1;
        }

        .toggle-info .toggle-title {
            font-size: 14px;
            font-weight: 500;
            color: var(--text-primary);
            margin: 0 0 2px 0;
        }

        .toggle-info .toggle-desc {
            font-size: 12px;
            color: var(--text-hint);
            margin: 0;
            line-height: 1.6;
        }

        .toggle-switch {
            position: relative;
            width: 40px;
            height: 22px;
            flex-shrink: 0;
            margin-left: 16px;
        }

        .toggle-switch input {
            opacity: 0;
            width: 0;
            height: 0;
        }

        .toggle-slider {
            position: absolute;
            cursor: pointer;
            top: 0; left: 0; right: 0; bottom: 0;
            background: #c9ccd0;
            border-radius: 22px;
            transition: 0.2s;
        }

        .toggle-slider::before {
            content: "";
            position: absolute;
            height: 18px;
            width: 18px;
            left: 2px;
            bottom: 2px;
            background: white;
            border-radius: 50%;
            transition: 0.2s;
            box-shadow: 0 1px 3px rgba(0,0,0,0.15);
        }

        .toggle-switch input:checked + .toggle-slider {
            background: var(--primary);
        }
        .toggle-switch input:focus-visible + .toggle-slider {
            outline: 2px solid var(--primary-hover);
            outline-offset: 3px;
        }
        .toggle-switch input:disabled + .toggle-slider { opacity: 0.5; cursor: not-allowed; }

        .toggle-switch input:checked + .toggle-slider::before {
            transform: translateX(18px);
        }

        /* ===== API Key Field ===== */
        .api-key-wrapper {
            position: relative;
            display: flex;
            align-items: center;
        }

        .api-key-wrapper .form-control {
            padding-right: 40px;
        }

        .api-key-input.masked {
            -webkit-text-security: disc;
        }

        .toggle-visibility-btn {
            position: absolute;
            right: 10px;
            background: none;
            border: none;
            color: var(--text-hint);
            cursor: pointer;
            padding: 2px;
            display: flex;
            align-items: center;
            transition: color 0.2s;
        }
        .toggle-visibility-btn:hover { color: var(--primary); }

        /* ===== Footer ===== */
        .footer-actions {
            position: sticky;
            bottom: 0;
            margin: 28px -28px -28px;
            padding: 16px 28px;
            border-top: 1px solid var(--border);
            border-radius: 0 0 12px 12px;
            background: rgba(255, 255, 255, 0.96);
            backdrop-filter: blur(8px);
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            z-index: 5;
            transition: box-shadow 0.2s ease, border-color 0.2s ease;
        }

        .footer-actions.dirty {
            border-top-color: rgba(0, 174, 236, 0.32);
            box-shadow: 0 -4px 16px rgba(24, 25, 28, 0.06);
        }

        .footer-primary {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 10px;
        }

        .btn {
            padding: 8px 20px;
            font-size: 13.5px;
            border-radius: 8px;
            cursor: pointer;
            font-weight: 500;
            transition: all 0.15s ease;
            border: none;
            font-family: inherit;
        }

        .btn-primary {
            background: var(--primary-hover);
            color: white;
            padding: 8px 24px;
        }
        .btn-primary:hover:not(:disabled) { background: #006589; }
        .btn-primary:disabled { background: #c9ccd0; cursor: not-allowed; }

        .btn-subtle {
            background: var(--bg-input);
            color: var(--text-secondary);
            border: 1px solid transparent;
            padding: 8px 14px;
        }
        .btn-subtle:hover:not(:disabled) {
            background: #eceef0;
            color: var(--text-primary);
        }

        .btn-ghost {
            background: transparent;
            color: var(--text-secondary);
            border: 1px solid var(--border);
        }
        .btn-ghost:hover:not(:disabled) { border-color: #c9ccd0; color: var(--text-primary); }

        .btn-reset {
            padding: 8px 14px;
            border-color: transparent;
            color: var(--text-hint);
        }
        .btn-reset:hover:not(:disabled) {
            border-color: #f3d1d1;
            background: #fff6f6;
            color: var(--error);
        }

        .dirty-pill {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            font-size: 12px;
            font-weight: 500;
            color: var(--warning);
            background: #fff6e5;
            padding: 4px 10px;
            border-radius: 999px;
        }

        .dirty-pill::before {
            content: "";
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: #e09100;
        }

        .status-msg {
            font-size: 13px;
            opacity: 0;
            transition: opacity 0.3s;
        }
        .status-msg.visible { opacity: 1; }
        .status-msg.success { color: var(--success); }
        .status-msg.error { color: var(--error); }

        /* ===== About Page ===== */
        .about-hero {
            text-align: center;
            padding: 20px 0 32px;
        }

        .about-logo {
            width: 64px;
            height: 64px;
            display: inline-block;
            margin-bottom: 16px;
        }

        .about-name {
            font-size: 20px;
            font-weight: 600;
            margin: 0 0 4px 0;
        }

        .about-tagline {
            font-size: 13px;
            color: var(--text-hint);
            margin: 0 0 12px 0;
        }

        .about-badge {
            display: inline-block;
            background: var(--primary-bg);
            color: var(--primary-hover);
            font-size: 12px;
            font-weight: 500;
            padding: 4px 12px;
            border-radius: 12px;
        }

        .about-links {
            display: flex;
            flex-direction: column;
            gap: 0;
            margin-top: 24px;
        }

        .about-link-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 14px 0;
            border-bottom: 1px solid #f0f1f3;
            font-size: 14px;
            color: var(--text-secondary);
            gap: 16px;
        }

        .about-link-row:last-child { border-bottom: none; }

        .about-link-value {
            color: var(--text-hint);
            font-size: 13px;
            text-align: right;
        }

        .about-link-anchor {
            color: var(--primary-hover);
            text-decoration: none;
            font-size: 13px;
            font-weight: 500;
        }
        .about-link-anchor:hover { text-decoration: underline; }

        /* ===== Divider ===== */
        .section-divider {
            height: 1px;
            background: #f0f1f3;
            margin: 24px 0;
        }

        /* ===== Provider Badges (Segmented Control) ===== */
        .provider-badges {
            display: inline-flex;
            flex-wrap: wrap;
            gap: 4px;
            padding: 4px;
            background: var(--bg-input);
            border: 1px solid var(--border);
            border-radius: 8px;
            margin-bottom: 0;
        }

        .provider-badge {
            display: inline-flex;
            align-items: center;
            gap: 7px;
            padding: 7px 16px;
            border-radius: 6px;
            border: 1px solid transparent;
            background: transparent;
            font-size: 13px;
            font-weight: 500;
            cursor: pointer;
            transition: all 0.15s ease;
            color: var(--text-secondary);
            font-family: inherit;
        }

        .provider-badge:hover {
            color: var(--text-primary);
        }

        .provider-badge.active {
            border-color: rgba(24, 25, 28, 0.06);
            background: var(--bg-card);
            color: var(--primary-hover);
            font-weight: 600;
            box-shadow: 0 1px 3px rgba(24, 25, 28, 0.08);
        }

        .provider-dot {
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: var(--success);
            flex-shrink: 0;
        }

        /* ===== Warning Banner ===== */
        .warning-banner {
            display: flex;
            align-items: flex-start;
            gap: 10px;
            padding: 12px 16px;
            background: #fff8e1;
            border: 1px solid #ffe082;
            border-radius: 6px;
            margin-bottom: 24px;
            font-size: 13px;
            color: #795548;
            line-height: 1.5;
        }

        .warning-banner svg { flex-shrink: 0; margin-top: 1px; }

        .conflict-banner {
            display: block;
        }

        .conflict-actions {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
            margin-top: 12px;
        }

        @media (max-width: 720px) {
            .header { padding: 12px 20px; position: static; }
            .container { display: block; padding: 0 16px; margin-top: 16px; }
            .sidebar {
                display: grid;
                grid-template-columns: repeat(4, minmax(0, 1fr));
                width: 100%;
                position: static;
                margin-bottom: 16px;
                padding: 4px;
            }
            .nav-item { justify-content: center; padding: 10px 4px; font-size: 13px; }
            .nav-icon { display: none; }
            .content { padding: 24px; }
            .footer-actions { margin: 24px -24px -24px; padding: 14px 24px; }
        }
        @media (max-width: 480px) {
            .header { padding: 12px 16px; }
            .container { padding: 0 12px; }
            .content { padding: 20px 16px; }
            .settings-group { padding: 16px; }
            .models-grid { grid-template-columns: 1fr; }
            .footer-actions { margin: 20px -16px -20px; padding: 14px 16px; }
            .btn { padding: 8px 16px; }
            .status-msg { flex-basis: 100%; }
        }
        @media (prefers-reduced-motion: reduce) {
            *, *::before { transition: none !important; }
        }
    `];

    @state() private phase: OptionsPhase = "loading";
    @state() private draft: ExtensionSettings | null = null;
    @state() private conflict: ExternalConflict | null = null;
    @state() private loadError = "";
    @state() private currentTab: TabId = "general";
    @state() private statusTone: "idle" | "success" | "error" = "idle";
    @state() private statusMessage = "";
    @state() private showApiKey = false;
    private baseline: ExtensionSettings | null = null;
    private pendingSave: PendingSave | null = null;
    private readonly retainedSaveAcknowledgementRevisions = new Set<string>();
    private unwatchSettings: (() => void) | null = null;
    private operationVersion = 0;
    private watchSequence = 0;
    private statusTimer: ReturnType<typeof setTimeout> | null = null;

    connectedCallback(): void {
        super.connectedCallback();
        void this.loadSettings();
    }

    disconnectedCallback(): void {
        this.operationVersion += 1;
        this.stopWatchingSettings();
        this.pendingSave = null;
        this.retainedSaveAcknowledgementRevisions.clear();
        this.clearStatusTimer();
        super.disconnectedCallback();
    }

    private canonicalKey(settings: ExtensionSettings): string {
        return JSON.stringify(mergeSettings(settings));
    }

    private get isDirty(): boolean {
        return this.draft !== null
            && this.baseline !== null
            && this.canonicalKey(this.draft) !== this.canonicalKey(this.baseline);
    }

    private stopWatchingSettings(): void {
        this.unwatchSettings?.();
        this.unwatchSettings = null;
    }

    private clearStatusTimer(): void {
        if (this.statusTimer === null) return;
        clearTimeout(this.statusTimer);
        this.statusTimer = null;
    }

    private clearStatus(): void {
        this.clearStatusTimer();
        this.statusTone = "idle";
        this.statusMessage = "";
    }

    private async loadSettings(): Promise<void> {
        const operation = ++this.operationVersion;
        this.stopWatchingSettings();
        this.clearStatus();
        this.showApiKey = false;
        this.phase = "loading";
        this.draft = null;
        this.baseline = null;
        this.conflict = null;
        this.pendingSave = null;
        this.retainedSaveAcknowledgementRevisions.clear();
        this.loadError = "";

        try {
            let latestSettingsDuringRead: ExtensionSettings | null = null;
            this.unwatchSettings = watchSettings((nextSettings, metadata) => {
                if (operation !== this.operationVersion || !this.isConnected) return;
                if (this.phase === "loading") {
                    latestSettingsDuringRead = mergeSettings(nextSettings);
                    return;
                }
                this.handleExternalSettings(nextSettings, metadata);
            });

            const settings = await getSettings();
            if (operation !== this.operationVersion || !this.isConnected) return;

            const reconciledSettings = latestSettingsDuringRead ?? mergeSettings(settings);
            this.draft = reconciledSettings;
            this.baseline = reconciledSettings;
            this.phase = "ready";
        } catch (error) {
            if (operation !== this.operationVersion || !this.isConnected) return;
            this.stopWatchingSettings();
            this.draft = null;
            this.baseline = null;
            this.phase = "error";
            this.loadError = error instanceof Error ? error.message : "未知错误";
        }
    }

    private handleExternalSettings(
        settings: ExtensionSettings,
        metadata: SettingsWatchMetadata,
    ): void {
        const sequence = ++this.watchSequence;
        const nextSettings = mergeSettings(settings);
        const revision = metadata.revision;
        const pendingSave = this.pendingSave;
        if (revision !== null && pendingSave && revision === pendingSave.revision) {
            this.retainedSaveAcknowledgementRevisions.delete(revision);
            pendingSave.ownWatchSequence = sequence;
            return;
        }
        if (revision !== null && this.retainedSaveAcknowledgementRevisions.delete(revision)) return;
        if (!this.draft || !this.baseline) return;

        if (this.conflict || this.phase === "saving" || (this.phase === "ready" && this.isDirty)) {
            this.conflict = { settings: nextSettings, sequence };
            this.clearStatus();
            return;
        }
        if (this.phase !== "ready") return;

        this.showApiKey = false;
        this.draft = nextSettings;
        this.baseline = nextSettings;
        this.conflict = null;
        this.clearStatus();
    }

    private handleFieldChange = (event: Event): void => {
        const field = event.currentTarget as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
        if (this.phase !== "ready" || !this.draft) {
            const draft = this.draft;
            if (draft) {
                const currentValues: Record<string, string | boolean> = {
                    defaultTab: draft.defaultTab,
                    generationEnabled: draft.generationEnabled,
                    copyFormat: draft.copyFormat,
                    downloadFormat: draft.downloadFormat,
                };
                const currentValue = currentValues[field.name];
                if (field instanceof HTMLInputElement && field.type === "checkbox") {
                    field.checked = Boolean(currentValue);
                } else if (typeof currentValue === "string") {
                    field.value = currentValue;
                }
            }
            return;
        }
        const nextValue = field instanceof HTMLInputElement && field.type === "checkbox" ? field.checked : field.value;
        this.draft = {
            ...this.draft,
            [field.name]: nextValue,
        };
        this.clearStatus();
    };

    private handleGenerationApiKeyChange = (event: Event): void => {
        const field = event.currentTarget as HTMLInputElement;
        if (this.phase !== "ready" || !this.draft) {
            const draft = this.draft;
            if (draft) {
                field.value = draft.generationProviderSettings[draft.generationProvider].apiKey;
            }
            return;
        }
        const provider = this.draft.generationProvider;
        const selectedProfile = this.draft.generationProviderSettings[provider];

        this.draft = {
            ...this.draft,
            generationProviderSettings: {
                ...this.draft.generationProviderSettings,
                [provider]: {
                    ...selectedProfile,
                    apiKey: field.value,
                },
            },
        };
        this.clearStatus();
    };

    private handleGenerationModelChange = (task: keyof GenerationModels, event: Event): void => {
        const field = event.currentTarget as HTMLInputElement;
        if (this.phase !== "ready" || !this.draft) {
            const draft = this.draft;
            if (draft) {
                field.value = draft.generationProviderSettings[draft.generationProvider].models[task];
            }
            return;
        }
        const provider = this.draft.generationProvider;
        const selectedProfile = this.draft.generationProviderSettings[provider];

        this.draft = {
            ...this.draft,
            generationProviderSettings: {
                ...this.draft.generationProviderSettings,
                [provider]: {
                    ...selectedProfile,
                    models: {
                        ...selectedProfile.models,
                        [task]: field.value,
                    },
                },
            },
        };
        this.clearStatus();
    };

    private handleReasoningEffortChange = (task: keyof GenerationReasoningEfforts, event: Event): void => {
        const field = event.currentTarget as HTMLSelectElement;
        const draft = this.draft;
        const value = field.value as GenerationReasoningEffort;
        const allowed = draft ? getGenerationProvider(draft.generationProvider).reasoningEfforts : [];
        if (this.phase !== "ready" || !draft || !allowed.includes(value)) {
            if (draft) {
                field.value = draft.generationProviderSettings[draft.generationProvider].reasoningEfforts[task];
            }
            return;
        }
        const provider = draft.generationProvider;
        const selectedProfile = draft.generationProviderSettings[provider];

        this.draft = {
            ...draft,
            generationProviderSettings: {
                ...draft.generationProviderSettings,
                [provider]: {
                    ...selectedProfile,
                    reasoningEfforts: {
                        ...selectedProfile.reasoningEfforts,
                        [task]: value,
                    },
                },
            },
        };
        this.clearStatus();
    };

    private renderReasoningEffortSelect(task: keyof GenerationReasoningEfforts, label: string) {
        const settings = this.draft;
        if (!settings) return html``;
        const provider = getGenerationProvider(settings.generationProvider);
        const value = settings.generationProviderSettings[settings.generationProvider].reasoningEfforts[task];
        const id = `${task}-reasoning-effort-${settings.generationProvider}`;

        return html`
            <div class="form-group">
                <label for=${id}>${label}</label>
                <select id=${id} class="form-control" data-reasoning-task=${task} .value=${live(value)} @change=${(event: Event) => this.handleReasoningEffortChange(task, event)}>
                    ${provider.reasoningEfforts.map((effort) => html`
                        <option value=${effort} ?selected=${effort === value}>${REASONING_EFFORT_LABELS[effort]}${effort === provider.defaultReasoningEfforts[task] && effort !== "default" ? "（默认）" : ""}</option>
                    `)}
                </select>
            </div>
        `;
    }

    private handleGenerationPromptTemplateChange = (
        task: keyof ExtensionSettings["generationPromptTemplates"],
        event: Event,
    ): void => {
        const field = event.currentTarget as HTMLTextAreaElement;
        if (this.phase !== "ready" || !this.draft) {
            if (this.draft) field.value = this.draft.generationPromptTemplates[task];
            return;
        }
        this.draft = {
            ...this.draft,
            generationPromptTemplates: {
                ...this.draft.generationPromptTemplates,
                [task]: field.value,
            },
        };
        this.clearStatus();
    };

    private setProvider(provider: GenerationProvider): void {
        if (this.phase !== "ready" || !this.draft) return;
        this.showApiKey = false;
        this.draft = {
            ...this.draft,
            generationProvider: provider,
        };
        this.clearStatus();
    }

    private handleReset(): void {
        if (this.phase !== "ready" || !this.draft) return;
        this.showApiKey = false;
        this.draft = mergeSettings(DEFAULT_SETTINGS);
        this.clearStatus();
    }

    private handleDiscard(): void {
        if (this.phase !== "ready" || !this.baseline) return;
        this.showApiKey = false;
        this.draft = mergeSettings(this.baseline);
        this.clearStatus();
    }

    private handleRetry(): void {
        if (this.phase !== "error") return;
        void this.loadSettings();
    }

    private handleLoadExternal(): void {
        if (this.phase !== "ready" || !this.conflict) return;
        this.showApiKey = false;
        this.draft = this.conflict.settings;
        this.baseline = this.conflict.settings;
        this.conflict = null;
        this.clearStatus();
    }

    private handleKeepLocal(): void {
        if (this.phase !== "ready" || !this.conflict || !this.draft) return;
        this.showApiKey = false;
        this.baseline = this.conflict.settings;
        this.conflict = null;
        this.clearStatus();
    }

    private toggleApiKeyVisibility(): void {
        if (this.phase !== "ready") return;
        this.showApiKey = !this.showApiKey;
    }

    private async handleSubmit(): Promise<void> {
        if (this.phase !== "ready" || !this.draft || this.conflict) return;

        const operation = this.operationVersion;
        const snapshot = this.draft;
        const revision = createSettingsWriteRevision();
        const pendingSave: PendingSave = {
            revision,
            ownWatchSequence: null,
        };
        this.pendingSave = pendingSave;
        this.phase = "saving";
        this.clearStatus();

        try {
            const savedSettings = await saveSettings(snapshot, revision);
            if (operation !== this.operationVersion || !this.isConnected) return;

            this.baseline = savedSettings;
            const ownWatchSequence = pendingSave.ownWatchSequence;
            const conflict = this.conflict as ExternalConflict | null;
            if (!conflict
                || (ownWatchSequence !== null && conflict.sequence <= ownWatchSequence)) {
                this.conflict = null;
            }
            if (ownWatchSequence === null) {
                if (this.retainedSaveAcknowledgementRevisions.size >= MAX_RETAINED_SAVE_ACKNOWLEDGEMENTS) {
                    const oldestRevision = this.retainedSaveAcknowledgementRevisions.values().next().value;
                    if (oldestRevision !== undefined) {
                        this.retainedSaveAcknowledgementRevisions.delete(oldestRevision);
                    }
                }
                this.retainedSaveAcknowledgementRevisions.add(pendingSave.revision);
            }
            this.pendingSave = null;
            this.phase = "ready";
            this.statusTone = "success";
            this.statusMessage = "设置已成功保存 ✓";
            this.statusTimer = setTimeout(() => {
                this.statusTimer = null;
                if (operation !== this.operationVersion || !this.isConnected) return;
                this.statusTone = "idle";
                this.statusMessage = "";
            }, 3000);
        } catch {
            if (operation !== this.operationVersion || !this.isConnected) return;
            this.pendingSave = null;
            this.phase = "ready";
            this.statusTone = "error";
            this.statusMessage = "保存失败，请重试";
        }
    }

    // ===== Icons =====
    private iconGeneral() {
        return html`<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>`;
    }
    private iconGeneration() {
        return html`<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path></svg>`;
    }
    private iconExport() {
        return html`<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>`;
    }
    private iconAbout() {
        return html`<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`;
    }

    // ===== Render Tabs =====
    private renderGenerationDisclosure() {
        const settings = this.draft;
        if (!settings) return html``;
        const provider = getGenerationProvider(settings.generationProvider);

        return html`
            <div class="generation-disclosure" id="generation-disclosure">
                <p>AI 会将完整字幕、视频信息和补充要求发送给当前所选的 ${provider.label}。扩展免费；AI API 费用由你向服务商支付。</p>
                <p>启用并保存后生效。若默认标签页为总结或阅读稿，打开支持且有字幕的视频会自动发起 AI 请求。</p>
                <details>
                    <summary>数据使用与隐私说明</summary>
                    <p>总结、阅读稿和 Markdown Note 发送的视频信息只有视频标题；视频 URL 和视频标识不会发送。按关注点总结还会发送你在面板中提交的关注点。</p>
                    <p>编辑关注点不会发起请求；点击总结按钮后才提交。关注点仅保留在当前面板会话，切换视频或成功切换字幕语言后清空。</p>
                    <p>API Key 保存在浏览器本地，仅发送给所选服务商的 API 用于认证。</p>
                    <p>查看、复制和下载原文字幕无需 API Key，也不会向 AI 服务商发送字幕。<a href="privacy.html" target="_blank" rel="noopener noreferrer">隐私政策</a></p>
                </details>
            </div>
        `;
    }

    private renderGeneral() {
        const settings = this.draft;
        if (!settings) return html``;
        return html`
            <h2 class="section-title">通用设置</h2>
            <p class="section-desc">控制面板的默认行为和显示偏好。</p>

            <div class="form-group">
                <label for="default-tab">默认标签页</label>
                <select id="default-tab" class="form-control" name="defaultTab" .value=${settings.defaultTab} @change=${this.handleFieldChange}>
                    <option value="original">原文</option>
                    <option value="intensive">阅读稿</option>
                    <option value="overview">总结</option>
                </select>
                <p class="hint">打开视频时，面板默认展示的视图。</p>
            </div>

            <div class="section-divider"></div>

            <div class="toggle-row ${settings.generationEnabled ? "enabled" : ""}">
                <div class="toggle-info">
                    <p class="toggle-title" id="generation-enabled-label">启用 AI 生成</p>
                    <p class="toggle-desc">使用自己的 API Key 生成总结和阅读稿。关闭后仍可阅读、复制和下载原文。</p>
                </div>
                <label class="toggle-switch">
                    <input type="checkbox" name="generationEnabled" aria-labelledby="generation-enabled-label" aria-describedby="generation-disclosure" .checked=${live(settings.generationEnabled)} @change=${this.handleFieldChange} />
                    <span class="toggle-slider"></span>
                </label>
            </div>
            ${this.renderGenerationDisclosure()}
        `;
    }

    private renderGeneration() {
        const settings = this.draft;
        if (!settings) return html``;
        const selectedProvider = getGenerationProvider(settings.generationProvider);
        const selectedProfile = settings.generationProviderSettings[settings.generationProvider];
        const isApiKeySet = selectedProfile.apiKey.trim().length > 0;

        return html`
            <div class="section-header">
                <h2 class="section-title">AI 生成</h2>
                <span class="ai-state-pill ${settings.generationEnabled ? "enabled" : ""}">
                    ${settings.generationEnabled ? "已启用" : "未启用"}
                </span>
            </div>
            <p class="section-desc">开启 AI 生成并配置你的服务商、模型与长期阅读偏好。</p>

            <div class="toggle-row ${settings.generationEnabled ? "enabled" : ""}">
                <div class="toggle-info">
                    <p class="toggle-title" id="generation-enabled-ai-label">启用 AI 生成</p>
                    <p class="toggle-desc">使用自己的 API Key 生成总结、阅读稿和 Markdown Note。关闭后仍可阅读、复制和下载原文。</p>
                </div>
                <label class="toggle-switch">
                    <input type="checkbox" name="generationEnabled" aria-labelledby="generation-enabled-ai-label" aria-describedby="generation-disclosure" .checked=${live(settings.generationEnabled)} @change=${this.handleFieldChange} />
                    <span class="toggle-slider"></span>
                </label>
            </div>

            ${this.renderGenerationDisclosure()}

            <section class="settings-group ${settings.generationEnabled ? "" : "ai-inactive"}" aria-labelledby="provider-heading">
                <h3 class="group-title" id="provider-heading">服务商与凭据</h3>
                <div class="form-group">
                    <div class="provider-badges" role="group" aria-label="模型提供商">
                        ${GENERATION_PROVIDERS.map((provider) => {
                            const hasKey = settings.generationProviderSettings[provider.id].apiKey.trim().length > 0;
                            return html`
                                <button
                                    type="button"
                                    class="provider-badge ${settings.generationProvider === provider.id ? "active" : ""}"
                                    data-provider=${provider.id}
                                    aria-pressed=${settings.generationProvider === provider.id}
                                    @click=${() => this.setProvider(provider.id)}
                                >
                                    <span>${provider.label}</span>
                                    ${hasKey ? html`<span class="provider-dot" aria-hidden="true" title="已配置 API Key"></span>` : ""}
                                </button>
                            `;
                        })}
                    </div>
                </div>

            ${keyed(settings.generationProvider, html`
            <div class="form-group">
                <div class="form-label-row">
                    <label for=${`generation-api-key-${settings.generationProvider}`}>API Key</label>
                    <span class="credential-status ${isApiKeySet ? "configured" : ""}">${isApiKeySet ? "已配置" : "未配置"}</span>
                </div>
                <div class="api-key-wrapper">
                    <input
                        class="form-control api-key-input ${this.showApiKey ? "" : "masked"}"
                        id=${`generation-api-key-${settings.generationProvider}`}
                        type="text"
                        name=${`generationApiKey-${settings.generationProvider}`}
                        data-setting="generationApiKey"
                        autocomplete="off"
                        autocapitalize="off"
                        spellcheck="false"
                        .value=${live(selectedProfile.apiKey)}
                        @input=${this.handleGenerationApiKeyChange}
                        placeholder="sk-..."
                    />
                    <button type="button" class="toggle-visibility-btn" @click=${this.toggleApiKeyVisibility} title="${this.showApiKey ? '隐藏' : '显示'}" aria-label=${this.showApiKey ? "隐藏 API Key" : "显示 API Key"} aria-pressed=${this.showApiKey}>
                        ${this.showApiKey
                ? html`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>`
                : html`<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>`
            }
                    </button>
                </div>
                <p class="hint">
                    仅保存在浏览器本地，用于所选服务商认证。
                    <a href=${selectedProvider.apiKeyHelpUrl} target="_blank" rel="noopener noreferrer">获取 ${selectedProvider.label} API Key</a>
                </p>
            </div>
            <div class="models-grid">
                <div class="form-group">
                    <label for=${`overview-model-${settings.generationProvider}`}>总结模型</label>
                    <input id=${`overview-model-${settings.generationProvider}`} class="form-control" type="text" data-task="overview" .value=${live(selectedProfile.models.overview)} @input=${(event: Event) => this.handleGenerationModelChange("overview", event)} placeholder=${selectedProvider.modelPlaceholder} />
                    <p class="hint">用于普通总结与按关注点总结。</p>
                </div>
                <div class="form-group">
                    <label for=${`intensive-model-${settings.generationProvider}`}>阅读稿模型</label>
                    <input id=${`intensive-model-${settings.generationProvider}`} class="form-control" type="text" data-task="intensive" .value=${live(selectedProfile.models.intensive)} @input=${(event: Event) => this.handleGenerationModelChange("intensive", event)} placeholder=${selectedProvider.modelPlaceholder} />
                    <p class="hint">用于阅读稿和 Markdown Note。</p>
                </div>
            </div>
            <p class="hint">${selectedProvider.modelHelpText}</p>
            <div class="models-grid reasoning-grid">
                ${this.renderReasoningEffortSelect("overview", "总结思考深度")}
                ${this.renderReasoningEffortSelect("intensive", "阅读稿思考深度")}
            </div>
            <p class="hint">思考越深，开始输出前等待越久；关闭或调低后出字更快。${selectedProvider.reasoningEfforts.includes("default")
                ? "不同模型支持的档位不同，选了模型不支持的档位会导致请求被拒绝；不确定时保留“模型默认”。"
                : ""}</p>
            `)}
            </section>

            <section class="settings-group ${settings.generationEnabled ? "" : "ai-inactive"}" aria-labelledby="preferences-heading">
                <h3 class="group-title" id="preferences-heading">长期阅读偏好</h3>
                <p class="hint group-desc">可选，保存后应用于每个视频。只针对当前视频的关键词或问题，在面板中填写即可。</p>
                <div class="form-group">
                    <label for="overview-preference">总结偏好（长期）</label>
                    <textarea id="overview-preference" class="form-control" .value=${settings.generationPromptTemplates.overview} @input=${(event: Event) => this.handleGenerationPromptTemplateChange("overview", event)} placeholder="例如：用简洁中文，保留重要限制和反例。" rows="3"></textarea>
                </div>

                <div class="form-group">
                    <label for="intensive-preference">阅读稿偏好（长期）</label>
                    <textarea id="intensive-preference" class="form-control" .value=${settings.generationPromptTemplates.intensive} @input=${(event: Event) => this.handleGenerationPromptTemplateChange("intensive", event)} placeholder="例如：保留完整推导、操作步骤和关键例子。" rows="3"></textarea>
                    <p class="hint">去掉口水话，保留过程与细节。补充要求同时用于 Markdown Note。</p>
                </div>
            </section>
        `;
    }

    private renderExport() {
        const settings = this.draft;
        if (!settings) return html``;
        return html`
            <h2 class="section-title">导出与复制</h2>
            <p class="section-desc">配置面板标题栏复制或下载原字幕时使用的默认格式。Markdown Note 使用独立导出动作。</p>

            <div class="form-group">
                <label for="copy-format">复制格式</label>
                <select id="copy-format" class="form-control" name="copyFormat" .value=${settings.copyFormat} @change=${this.handleFieldChange}>
                    <option value="readable_text">纯文本（适合阅读）</option>
                    <option value="timestamped_text">带时间戳的文本</option>
                </select>
                <p class="hint">点击面板标题栏的复制按钮时使用的格式。</p>
            </div>
            
            <div class="form-group">
                <label for="download-format">下载格式</label>
                <select id="download-format" class="form-control" name="downloadFormat" .value=${settings.downloadFormat} @change=${this.handleFieldChange}>
                    <option value="txt">TXT 纯文本</option>
                    <option value="srt">SRT 字幕文件</option>
                </select>
                <p class="hint">点击面板标题栏的下载按钮时使用的格式。</p>
            </div>
        `;
    }

    private renderAbout() {
        return html`
            <div class="about-hero">
                <img class="about-logo" src="icons/icon128.png" alt="" width="64" height="64" />
                <h2 class="about-name">可读字幕 Readable Captions</h2>
                <p class="about-tagline">帮你判断长视频要不要看，并带走关键信息。</p>
                <span class="about-badge">v0.1.0 · Beta</span>
            </div>
            
            <div class="about-links">
                <div class="about-link-row">
                    <span>平台支持</span>
                    <span class="about-link-value">Bilibili</span>
                </div>
                <div class="about-link-row">
                    <span>字幕来源</span>
                    <span class="about-link-value">Bilibili 提供的可用字幕</span>
                </div>
                <div class="about-link-row">
                    <span>费用</span>
                    <span class="about-link-value">扩展免费 · AI API 按服务商计费</span>
                </div>
                <div class="about-link-row">
                    <span>AI 生成</span>
                    <span class="about-link-value">总结 / 阅读稿 / Markdown Note</span>
                </div>
                <div class="about-link-row">
                    <span>隐私政策</span>
                    <a class="about-link-anchor" href="privacy.html" target="_blank" rel="noopener noreferrer">查看隐私政策</a>
                </div>
            </div>
        `;
    }

    render() {
        const tabContent = () => {
            switch (this.currentTab) {
                case "general": return this.renderGeneral();
                case "generation": return this.renderGeneration();
                case "export": return this.renderExport();
                case "about": return this.renderAbout();
            }
        };

        return html`
            <div class="header">
                <div class="header-left">
                    <img class="header-logo" src="icons/icon48.png" alt="" width="32" height="32" />
                    <h1>可读字幕 设置</h1>
                </div>
                <span class="header-version">v0.1.0</span>
            </div>

            <div class="container">
                <nav class="sidebar" aria-label="设置分类">
                    <button type="button" class="nav-item ${this.currentTab === "general" ? "active" : ""}" aria-current=${this.currentTab === "general" ? "page" : "false"} @click=${() => this.currentTab = "general"}>
                        ${this.iconGeneral()}通用设置
                    </button>
                    <button type="button" class="nav-item ${this.currentTab === "generation" ? "active" : ""}" aria-current=${this.currentTab === "generation" ? "page" : "false"} @click=${() => this.currentTab = "generation"}>
                        ${this.iconGeneration()}AI 生成
                    </button>
                    <button type="button" class="nav-item ${this.currentTab === "export" ? "active" : ""}" aria-current=${this.currentTab === "export" ? "page" : "false"} @click=${() => this.currentTab = "export"}>
                        ${this.iconExport()}导出偏好
                    </button>
                    <button type="button" class="nav-item ${this.currentTab === "about" ? "active" : ""}" aria-current=${this.currentTab === "about" ? "page" : "false"} @click=${() => this.currentTab = "about"}>
                        ${this.iconAbout()}关于
                    </button>
                </nav>

                <div class="content">
                    ${this.currentTab === "about" ? this.renderAbout() : html`
                        ${this.phase === "loading" ? html`
                            <div class="lifecycle-state" role="status">正在加载设置…</div>
                        ` : ""}
                        ${this.phase === "error" ? html`
                            <div class="lifecycle-state" role="alert">
                                <p>无法加载设置：${this.loadError}</p>
                                <button type="button" class="btn btn-ghost" @click=${this.handleRetry}>重试</button>
                            </div>
                        ` : ""}

                        <fieldset class="settings-fieldset" ?disabled=${this.phase !== "ready"}>
                            ${this.draft ? tabContent() : ""}

                            ${this.conflict ? html`
                                <div class="warning-banner conflict-banner">
                                    检测到其他设置页面保存了更新。请选择要使用的版本。
                                    <div class="conflict-actions">
                                        <button type="button" class="btn btn-ghost" @click=${this.handleLoadExternal}>
                                            载入外部设置
                                        </button>
                                        <button type="button" class="btn btn-ghost" @click=${this.handleKeepLocal}>
                                            保留当前编辑
                                        </button>
                                    </div>
                                </div>
                            ` : ""}

                            <div class="footer-actions ${this.isDirty && this.phase === "ready" && !this.conflict ? "dirty" : ""}">
                                <div class="footer-primary">
                                    <button
                                        type="button"
                                        class="btn btn-primary"
                                        @click=${this.handleSubmit}
                                        ?disabled=${this.phase !== "ready" || !this.draft || this.conflict !== null}
                                    >
                                        ${this.phase === "saving" ? "保存中..." : "保存设置"}
                                    </button>
                                    ${this.isDirty && this.phase === "ready" && !this.conflict ? html`
                                        <button
                                            type="button"
                                            class="btn btn-subtle"
                                            @click=${this.handleDiscard}
                                        >
                                            放弃修改
                                        </button>
                                        <span class="dirty-pill">有未保存的更改</span>
                                    ` : ""}
                                    <span role="status" class="status-msg ${this.statusTone} ${this.statusTone !== 'idle' ? 'visible' : ''}">
                                        ${this.statusMessage}
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    class="btn btn-ghost btn-reset"
                                    @click=${this.handleReset}
                                    ?disabled=${this.phase !== "ready" || !this.draft}
                                >
                                    恢复默认
                                </button>
                            </div>
                        </fieldset>
                    `}
                </div>
            </div>
        `;
    }
}
