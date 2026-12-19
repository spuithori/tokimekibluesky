import { describe, it, expect } from 'vitest';
import { migrate } from './migrations';
import { LEGACY_THEME_RKEYS } from '$lib/theme/legacyMap';
import { createDefaultSettings, CURRENT_VERSION, DEFAULT_LABELER_SETTINGS, TOKIMEKI_LABELER_SETTINGS } from './defaults';
import { ANNOUNCEMENT_IDS } from '$lib/announce/ids';

describe('migrate', () => {
    it('returns fresh defaults for non-object input', () => {
        expect(migrate(undefined)).toEqual(createDefaultSettings());
        expect(migrate(null)).toEqual(createDefaultSettings());
        expect(migrate('garbage')).toEqual(createDefaultSettings());
        expect(migrate(42)).toEqual(createDefaultSettings());
    });

    it('brings a versionless payload up to the current version', () => {
        const result = migrate({});
        expect(result.version).toBe(CURRENT_VERSION);
        // v2 step sets skin only when design exists; v3 step backfills embed.klipy.
        expect(result.embed.klipy).toBe(true);
    });

    it('runs the v1 -> v2 step (skin reset) when design is present', () => {
        const result = migrate({ version: 1, design: { skin: 'legacy-skin', theme: 'defaut-1' } });
        expect(result.design.skin).toBe('default');
        expect(result.version).toBe(CURRENT_VERSION);
    });

    it('runs the v2 -> v3 step (klipy backfill) without clobbering other embeds', () => {
        const result = migrate({ version: 2, embed: { x: false, youtube: false } });
        expect(result.embed.klipy).toBe(true);
        expect(result.embed.x).toBe(false);
        expect(result.embed.youtube).toBe(false);
    });

    it('preserves an existing klipy=false through the v3 step', () => {
        const result = migrate({ version: 2, embed: { klipy: false } });
        expect(result.embed.klipy).toBe(false);
    });

    it('keeps a current (v3) payload intact and backfills missing keys', () => {
        const result = migrate({
            version: 3,
            general: { repostConfirmSkip: true },
        });
        expect(result.general.repostConfirmSkip).toBe(true);
        // Drift/missing keys are backfilled from defaults.
        expect(result.general.deleteConfirmSkip).toBe(false);
        expect(result.design.fontSize).toBe(2);
        expect(result.general.dataSaver).toBe(false);
    });

    it('converts a legacy named theme to its defaut-N id', () => {
        // oldIds index of 'royalblue' is 3 -> 'defaut-4'
        const result = migrate({ version: 3, design: { skin: 'default', theme: 'royalblue' } });
        expect(result.design.theme).toBe('defaut-4');
    });

    it('leaves an already-converted theme id unchanged', () => {
        const result = migrate({ version: 3, design: { skin: 'default', theme: 'defaut-10' } });
        expect(result.design.theme).toBe('defaut-10');
    });

    it('migrates the twilight skin to default + darkmode', () => {
        const result = migrate({ version: 3, design: { skin: 'twilight', theme: 'jade' } });
        expect(result.design.skin).toBe('default');
        expect(result.design.darkmode).toBe(true);
        // 'jade' is oldIds index 9 -> 'defaut-10'
        expect(result.design.theme).toBe('defaut-10');
    });

    it('preserves unknown keys non-destructively', () => {
        const result = migrate({
            version: 3,
            general: { futureFlag: 'keep-me' },
            brandNewCategory: { a: 1 },
        }) as any;
        expect(result.general.futureFlag).toBe('keep-me');
        expect(result.brandNewCategory).toEqual({ a: 1 });
    });

    it('deep-merges nested objects while taking arrays verbatim', () => {
        const result = migrate({
            version: 3,
            design: { reactionButtons: { shown: ['like'] } },
        });
        // array replaced wholesale, not element-merged
        expect(result.design.reactionButtons.shown).toEqual(['like']);
        // sibling nested defaults are backfilled
        expect(result.design.reactionButtons.reply.showCounts).toBe(true);
    });

    it('is idempotent on its own output', () => {
        const once = migrate({ version: 1, design: { skin: 'x', theme: 'lightpink' } });
        const twice = migrate(once);
        expect(twice).toEqual(once);
    });

    it('does not mutate the input object', () => {
        const input = { version: 3, design: { skin: 'twilight', theme: 'jade' } };
        const snapshot = structuredClone(input);
        migrate(input);
        expect(input).toEqual(snapshot);
    });

    it('folds legacy stateSettings into the unified tree (v3 -> v4)', () => {
        const result = migrate(
            { version: 3 },
            { stateSettings: { translationModel: 'llm', autoTranslate: true, markedUnread: true, disableEmbedVia: true } },
        );
        expect(result.version).toBe(CURRENT_VERSION);
        expect(result.general.translationModel).toBe('llm');
        expect(result.general.autoTranslate).toBe(true);
        expect(result.general.markedUnread).toBe(true);
        expect(result.embed.disableEmbedVia).toBe(true);
    });

    it('falls back to defaults for the four keys when stateSettings is absent', () => {
        const result = migrate({ version: 3 });
        expect(result.general.translationModel).toBe('nmt');
        expect(result.general.autoTranslate).toBe(false);
        expect(result.general.markedUnread).toBe(false);
        expect(result.embed.disableEmbedVia).toBe(false);
    });

    it('does not re-fold stateSettings once already at v4', () => {
        const result = migrate(
            { version: 4, general: { translationModel: 'nmt' } },
            { stateSettings: { translationModel: 'llm' } },
        );
        expect(result.general.translationModel).toBe('nmt');
    });

    const sampleMute = {
        enabled: true,
        word: 'foo',
        period: { start: '00:00', end: '23:59' },
        ignoreCaseSensitive: false,
        regExp: false,
    };

    it('folds legacy keywordMutes into moderation (v4 -> v5)', () => {
        const result = migrate({ version: 4 }, { keywordMutes: [sampleMute] });
        expect(result.version).toBe(CURRENT_VERSION);
        expect(result.moderation.keywordMutes).toEqual([sampleMute]);
    });

    it('preserves existing moderation fields while folding keywordMutes', () => {
        const result = migrate(
            {
                version: 4,
                moderation: { contentLabels: { porn: 'hide' } },
            },
            { keywordMutes: [{ ...sampleMute, word: 'bar' }] },
        );
        expect(result.moderation.contentLabels.porn).toBe('hide');
        expect(result.moderation.keywordMutes[0].word).toBe('bar');
    });

    it('initialises keywordMutes to [] when no legacy data exists (v4 -> v5)', () => {
        const result = migrate({ version: 4 });
        expect(result.version).toBe(CURRENT_VERSION);
        expect(result.moderation.keywordMutes).toEqual([]);
    });

    it('is idempotent on a v5 payload', () => {
        const once = migrate({ version: 4 }, { keywordMutes: [sampleMute] });
        const twice = migrate(once);
        expect(twice).toEqual(once);
    });

    it('does not re-fold keywordMutes once already at v5', () => {
        const kept = [{ ...sampleMute, word: 'kept' }];
        const result = migrate(
            { version: 5, moderation: { keywordMutes: kept } },
            { keywordMutes: [{ ...sampleMute, word: 'incoming' }] },
        );
        expect(result.moderation.keywordMutes).toEqual(kept);
    });

    const sampleLabeler = { did: 'did:plc:x', labels: { spam: 'hide', 'custom-label': 'warn' } };

    it('folds legacy labelerSettings into moderation (v5 -> v6)', () => {
        const result = migrate({ version: 5 }, { labelerSettings: [sampleLabeler] });
        expect(result.version).toBe(CURRENT_VERSION);
        expect(result.moderation.labelers).toEqual([sampleLabeler, TOKIMEKI_LABELER_SETTINGS]);
    });


    it('backfills DEFAULT_LABELER_SETTINGS when no legacy labelerSettings (v5 -> v6)', () => {
        const result = migrate({ version: 5, moderation: { labelers: [] } });
        expect(result.moderation.labelers).toEqual(DEFAULT_LABELER_SETTINGS);
    });

    it('preserves sibling moderation fields through the v5 -> v6 fold', () => {
        const result = migrate(
            { version: 5, moderation: { contentLabels: { porn: 'hide' }, keywordMutes: [sampleMute] } },
            { labelerSettings: [sampleLabeler] },
        );
        expect(result.moderation.contentLabels.porn).toBe('hide');
        expect(result.moderation.keywordMutes).toEqual([sampleMute]);
        expect(result.moderation.labelers).toEqual([sampleLabeler, TOKIMEKI_LABELER_SETTINGS]);
    });

    it('is idempotent on a v6 payload', () => {
        const once = migrate({ version: 5 }, { labelerSettings: [sampleLabeler] });
        const twice = migrate(once);
        expect(twice).toEqual(once);
    });

    it('does not re-fold labelerSettings once already at v6', () => {
        const kept = [{ ...sampleLabeler, did: 'did:plc:kept' }];
        const result = migrate(
            { version: 6, moderation: { labelers: kept } },
            { labelerSettings: [{ ...sampleLabeler, did: 'did:plc:incoming' }] },
        );
        expect(result.moderation.labelers).toEqual([...kept, TOKIMEKI_LABELER_SETTINGS]);
    });

    it('normalizes folded labelerSettings (drops malformed entries and out-of-range values, keeps custom keys)', () => {
        const result = migrate({ version: 5 }, {
            labelerSettings: [
                { did: 'did:plc:ok', labels: { 'custom-x': 'warn', bad: 'nope', spam: 'hide' } },
                { did: 123, labels: {} },
                { labels: {} },
                'garbage',
            ],
        });
        expect(result.moderation.labelers).toEqual([
            { did: 'did:plc:ok', labels: { 'custom-x': 'warn', spam: 'hide' } },
            TOKIMEKI_LABELER_SETTINGS,
        ]);
    });

    it('folds the legacy isRepeater flag into onboarding.completed (v6 -> v7)', () => {
        const result = migrate({ version: 6 }, { isRepeater: 'true' });
        expect(result.onboarding).toEqual({ completed: true, tourSeen: false });
    });

    it('leaves onboarding incomplete when isRepeater is absent (v6 -> v7)', () => {
        const result = migrate({ version: 6 });
        expect(result.onboarding.completed).toBe(false);
        expect(result.columnCatalog.collapsed).toEqual(['merge', 'atmosphere', 'local']);
    });

    it('does not re-fold isRepeater once already at v7', () => {
        const result = migrate({ version: 7, onboarding: { completed: false, tourSeen: true } }, { isRepeater: 'true' });
        expect(result.onboarding).toEqual({ completed: false, tourSeen: true });
    });
});

describe('v7 -> v8 support prompt seeding', () => {
    it('marks any pre-existing settings payload as qualified so users from before the deploy see the prompt once', () => {
        const result = migrate({ version: 7, onboarding: { completed: true, tourSeen: true } });
        expect(result.support).toEqual({
            dismissed: false,
            qualified: true,
            firstActiveDay: '',
            lastActiveDay: '',
            activeDays: 0,
            plan: '',
            planCheckedDay: '',
        });
    });

    it('leaves a brand-new install unqualified', () => {
        expect(migrate(undefined).support.qualified).toBe(false);
    });

    it('keeps a v8 payload untouched', () => {
        const result = migrate({ version: 8, support: { dismissed: true, qualified: true, activeDays: 3 } });
        expect(result.support.dismissed).toBe(true);
        expect(result.support.activeDays).toBe(3);
    });
});

describe('v8 -> v9 TOKIMEKI labeler preference seeding', () => {
    it('appends the TOKIMEKI labeler to an existing labeler list without touching other entries', () => {
        const result = migrate({ version: 8, moderation: { labelers: [{ did: 'did:plc:other', labels: { spam: 'hide' } }] } });
        expect(result.moderation.labelers).toEqual([
            { did: 'did:plc:other', labels: { spam: 'hide' } },
            TOKIMEKI_LABELER_SETTINGS,
        ]);
    });

    it('does not duplicate an entry that is already there', () => {
        const custom = { did: TOKIMEKI_LABELER_SETTINGS.did, labels: { supporter: 'ignore' } };
        const result = migrate({ version: 8, moderation: { labelers: [custom] } });
        expect(result.moderation.labelers).toEqual([custom]);
    });

    it('falls back to defaults (which include the TOKIMEKI labeler) when no list is stored', () => {
        const result = migrate({ version: 8 });
        expect(result.moderation.labelers.some((labeler) => labeler.did === TOKIMEKI_LABELER_SETTINGS.did)).toBe(true);
    });
});

describe('migrate v9 -> v10 (theme at-uri)', () => {
    it('moves a skin that pointed at a migrated Supabase theme to its official at-uri', () => {
        const result = migrate({ version: 9, design: { skin: '11ebee9d-aeee-48ad-9bd1-3cdb15fec8ef' } });
        expect(result.design.skin).toBe('at://did:plc:4tr5dqti7nmu6g2czpthntak/tech.tokimeki.theme.theme/monstera');
    });

    it('leaves built-in and unknown skins as they are', () => {
        expect(migrate({ version: 9, design: { skin: 'default' } }).design.skin).toBe('default');
        const unknown = '00000000-0000-4000-8000-000000000000';
        expect(LEGACY_THEME_RKEYS[unknown]).toBeUndefined();
        expect(migrate({ version: 9, design: { skin: unknown } }).design.skin).toBe(unknown);
    });
});

describe('migrate v10 -> v11 (feature announcements)', () => {
    it('leaves every announcement unseen for a user who was here before announcements existed', () => {
        expect(migrate({ version: 10 }).announcements.seen).toEqual([]);
    });

    it('treats a brand-new user as having seen every announcement that already exists', () => {
        expect(migrate(undefined).announcements.seen).toEqual([...ANNOUNCEMENT_IDS]);
    });

    it('keeps what a current user has already seen', () => {
        expect(migrate({ version: 11, announcements: { seen: ['calls'] } }).announcements.seen).toEqual(['calls']);
        expect(migrate({ version: 11, announcements: { seen: [] } }).announcements.seen).toEqual([]);
    });
});
