import { pickDaily } from './picker.js';

// TODO: MAKE SURE THIS IS ALWAYS UP-TO-DATE
const EXCLUDED_CARD_IDS = new Set([30037, 30058, 30059, 30060, 30061]);
const EXCLUDED_FROM_ID = 30141; // Excludes this ID and everything greater than it (99% correlates to newer cards, with a few exceptions)

export const isExcludedCard = (id) => EXCLUDED_CARD_IDS.has(id) || id >= EXCLUDED_FROM_ID;

export const MODES = [
    {
        mode: 'uma', nameKey: 'uma', idKey: 'uma_id', file: 'umaInfos.json',
        filter: () => true,
        toEntry: (u) => ({ id: u.game_id, name: u.name_en, addedOn: u['added-on'] ?? null }),
    },
    {
        mode: 'support-card', nameKey: 'support-card', idKey: 'support_card_id', file: 'supportCards.json',
        filter: (c) => !EXCLUDED_CARD_IDS.has(c.game_id),
        toEntry: (c) => ({
            id: c.game_id,
            name: `[${c.card_title}] ${c.chara_name}`,
            addedOn: c['added-on'] ?? null,
        }),
    },
    {
        mode: 'skill', nameKey: 'skill', idKey: 'skill_id', file: 'skills.json',
        filter: (s) => s.grade_value !== 0 && s.skill_category !== 101 && s.grade_value !== -500,
        toEntry: (s) => ({ id: s.skill_id, name: s.skill_name, addedOn: s['added-on'] ?? null }),
    },
];

export const modeConfig = (mode) => MODES.find((m) => m.mode === mode);

// Browser helpers: they resolve to null instead of throwing, so a missing optional file only breaks what needs it (the daily answer, a hint) and not the whole page.
export async function fetchJsonOrNull(url, options) {
    try {
        const res = await fetch(url, options);
        return res.ok ? await res.json() : null;
    } catch (e) {
        return null;
    }
}

export const loadDailyHistory = () =>
    fetchJsonOrNull('/assets/data/daily-history.json', { cache: 'no-cache' });

/**
 * What the site calls. `raw` is the data JSON array for the mode.
 * Uses today's row in daily-history.json; only if the row is missing does it pick one itself.
 * Returns the raw data entry, or null if the id in history is no longer in the data.
 */
export function resolveDaily(cfg, raw, history, dateKey) {
    let id = history.find((r) => r.date === dateKey)?.[cfg.idKey];
    if (id == null) {
        id = pickDaily({
            pool: raw.filter(cfg.filter).map(cfg.toEntry),
            history, idKey: cfg.idKey, dateKey, mode: cfg.mode,
        })?.id;
    }
    return raw.find((e) => cfg.toEntry(e).id === id) ?? null;
}