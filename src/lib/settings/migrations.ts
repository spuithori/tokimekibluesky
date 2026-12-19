import type { Settings } from './types';
import { createDefaultSettings } from './defaults';
import { oldThemeConvert } from '$lib/theme/builtin';
import { legacyThemeUri } from '$lib/theme/legacyMap';
import { TOKIMEKI_LABELER_SETTINGS } from './defaults';

/**
 * Pure (DOM/localStorage-free) settings migration. Brings an arbitrary stored
 * payload up to CURRENT_VERSION, applies the idempotent skin/theme
 * normalisations that used to live inline in (app)/+layout.svelte, then
 * deep-merges against the defaults so missing keys are backfilled (resolving
 * schema drift) while unknown keys are preserved (non-destructive — a newer
 * client on another device must not lose keys this build doesn't know yet).
 */

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function deepMerge<T>(defaults: T, stored: unknown): T {
    if (!isPlainObject(stored)) {
        return defaults;
    }

    const result: Record<string, unknown> = { ...(defaults as Record<string, unknown>) };

    for (const key of Object.keys(stored)) {
        const storedValue = stored[key];
        const defaultValue = result[key];

        if (isPlainObject(defaultValue) && isPlainObject(storedValue)) {
            result[key] = deepMerge(defaultValue, storedValue);
        } else {
            // Arrays, primitives and unknown keys: take the stored value verbatim.
            result[key] = storedValue;
        }
    }

    return result as T;
}

const LABEL_PREFS = new Set(['hide', 'warn', 'ignore']);

function normalizeLabelers(value: unknown): unknown[] {
    if (!Array.isArray(value)) {
        return [];
    }
    const result: { did: string; labels: Record<string, string> }[] = [];
    for (const entry of value) {
        if (!isPlainObject(entry) || typeof entry.did !== 'string') {
            continue;
        }
        const labels: Record<string, string> = {};
        if (isPlainObject(entry.labels)) {
            for (const [key, pref] of Object.entries(entry.labels)) {
                if (typeof pref === 'string' && LABEL_PREFS.has(pref)) {
                    labels[key] = pref;
                }
            }
        }
        result.push({ did: entry.did, labels });
    }
    return result;
}

export function migrate(
    rawSettings: unknown,
    legacy?: { stateSettings?: unknown; keywordMutes?: unknown; labelerSettings?: unknown; isRepeater?: unknown },
): Settings {
    const defaults = createDefaultSettings();

    if (!isPlainObject(rawSettings)) {
        return defaults;
    }

    const stored = structuredClone(rawSettings) as Record<string, any>;

    if (!stored.version) {
        stored.version = 1;
    }

    if (stored.version < 2) {
        if (isPlainObject(stored.design)) {
            stored.design.skin = 'default';
        }
        stored.version = 2;
    }

    if (stored.version < 3) {
        if (!isPlainObject(stored.embed)) {
            stored.embed = {};
        }
        if ((stored.embed as Record<string, unknown>).klipy === undefined) {
            (stored.embed as Record<string, unknown>).klipy = true;
        }
        stored.version = 3;
    }

    // Idempotent theme normalisation (previously ran every boot in +layout.svelte).
    if (isPlainObject(stored.design)) {
        const design = stored.design as Record<string, any>;

        if (design.skin === 'default' || design.skin === 'twilight') {
            const convertedTheme = oldThemeConvert(design.theme);
            if (convertedTheme) {
                design.theme = convertedTheme;
            }
        }

        if (design.skin === 'twilight') {
            design.skin = 'default';
            design.darkmode = true;
        }
    }

    // v3 -> v4: fold the legacy 'stateSettings' localStorage key into the unified
    // tree, distributing its keys to their meaningful categories.
    if (stored.version < 4) {
        if (isPlainObject(legacy?.stateSettings)) {
            const stateSettings = legacy.stateSettings as Record<string, any>;
            if (!isPlainObject(stored.general)) stored.general = {};
            if (!isPlainObject(stored.embed)) stored.embed = {};
            const general = stored.general as Record<string, any>;
            const embed = stored.embed as Record<string, any>;
            if (stateSettings.translationModel !== undefined) general.translationModel = stateSettings.translationModel;
            if (stateSettings.autoTranslate !== undefined) general.autoTranslate = stateSettings.autoTranslate;
            if (stateSettings.markedUnread !== undefined) general.markedUnread = stateSettings.markedUnread;
            if (stateSettings.disableEmbedVia !== undefined) embed.disableEmbedVia = stateSettings.disableEmbedVia;
        }
        stored.version = 4;
    }

    if (stored.version < 5) {
        if (!isPlainObject(stored.moderation)) stored.moderation = {};
        if (legacy && Array.isArray(legacy.keywordMutes)) {
            (stored.moderation as Record<string, any>).keywordMutes = legacy.keywordMutes;
        }
        stored.version = 5;
    }

    if (stored.version < 6) {
        if (!isPlainObject(stored.moderation)) stored.moderation = {};
        if (legacy && Array.isArray(legacy.labelerSettings)) {
            (stored.moderation as Record<string, any>).labelers = normalizeLabelers(legacy.labelerSettings);
        } else {
            delete (stored.moderation as Record<string, any>).labelers;
        }
        stored.version = 6;
    }

    if (stored.version < 7) {
        if (!isPlainObject(stored.onboarding)) stored.onboarding = {};
        if (legacy?.isRepeater === 'true' || legacy?.isRepeater === true) {
            (stored.onboarding as Record<string, unknown>).completed = true;
        }
        stored.version = 7;
    }

    if (stored.version < 8) {
        stored.support = { qualified: true };
        stored.version = 8;
    }

    if (stored.version < 9) {
        const moderation = isPlainObject(stored.moderation) ? (stored.moderation as Record<string, any>) : undefined;
        if (moderation && Array.isArray(moderation.labelers)) {
            const present = moderation.labelers.some((entry: unknown) => isPlainObject(entry) && entry.did === TOKIMEKI_LABELER_SETTINGS.did);
            if (!present) {
                moderation.labelers = [...moderation.labelers, structuredClone(TOKIMEKI_LABELER_SETTINGS)];
            }
        }
        stored.version = 9;
    }

    if (stored.version < 10) {
        const design = isPlainObject(stored.design) ? (stored.design as Record<string, any>) : undefined;
        const uri = legacyThemeUri(design?.skin);
        if (design && uri) {
            design.skin = uri;
        }
        stored.version = 10;
    }

    if (stored.version < 11) {
        stored.announcements = { seen: [] };
        stored.version = 11;
    }

    return deepMerge(defaults, stored);
}
