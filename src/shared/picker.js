export const DEFAULTS = {
    windowDays: 90,          // Minimum time before an answer can be used again
    neverPickedWeight: 1.5,  // Boost for entries that have nevere been selected
    newWeight: 4,            // Boost for recently added entries
    newDays: 90,
    minCandidates: 10,
};

const DAY_MS = 86400000;
const toMs = (key) => Date.parse(`${key}T12:00:00Z`);

export const daysBetween = (a, b) => Math.round((toMs(b) - toMs(a)) / DAY_MS);

export function addDays(key, n) {
    return new Date(toMs(key) + n * DAY_MS).toISOString().slice(0, 10);
}

// 'YYYY-MM-DD' in EST
export function todayKeyEST(now = new Date()) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(now);
}

// cyrb53 string hash
export function hashString(str, seed = 0) {
    let h1 = 0xdeadbeef ^ seed;
    let h2 = 0x41c6ce57 ^ seed;
    for (let i = 0; i < str.length; i++) {
        const ch = str.charCodeAt(i);
        h1 = Math.imul(h1 ^ ch, 2654435761);
        h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

export function mulberry32(seed) {
    let a = seed | 0;
    return function () {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/**
 * pool:     [{ id, addedOn?: 'YYYY-MM-DD', availableFrom?: 'YYYY-MM-DD' }]
 * history:  rows like { date, skill_id, ... }; rows dated on/after dateKey are ignored,
 *           so the result for a date never depends on days that come after it
 * idKey:    which history field holds this mode's id ('skill_id', ...)
 * returns:  the chosen pool entry, or null if nothing is eligible
 */
export function pickDaily({ pool, history, idKey, dateKey, mode, options = {} }) {
    const opt = { ...DEFAULTS, ...options };

    const lastPicked = new Map(); // id -> most recent date before dateKey
    for (const row of history) {
        const id = row[idKey];
        if (id == null || row.date >= dateKey) continue;
        const prev = lastPicked.get(id);
        if (!prev || row.date > prev) lastPicked.set(id, row.date);
    }

    const eligible = [...pool].sort((a, b) => a.id - b.id);
    
    if (eligible.length === 0) return null;

    let candidates = eligible.filter((e) => {
        const lp = lastPicked.get(e.id);
        return !lp || daysBetween(lp, dateKey) > opt.windowDays;
    });

    // Pool too small for the window: fall back to the least recently used entries.
    const floor = Math.min(opt.minCandidates, eligible.length);
    if (candidates.length < floor) {
        candidates = [...eligible]
            .sort((a, b) =>
                (lastPicked.get(a.id) ?? '').localeCompare(lastPicked.get(b.id) ?? '') || a.id - b.id)
            .slice(0, floor);
    }

    const weightOf = (e) => {
        let w = 1;
        if (!lastPicked.has(e.id)) w *= opt.neverPickedWeight;
        if (e.addedOn) {
            const age = daysBetween(e.addedOn, dateKey);
            if (age >= 0 && age <= opt.newDays) w *= opt.newWeight;
        }
        return w;
    };

    const weights = candidates.map(weightOf);
    const total = weights.reduce((s, w) => s + w, 0);
    let r = mulberry32(hashString(`${mode}:${dateKey}`) >>> 0)() * total;
    for (let i = 0; i < candidates.length; i++) {
        r -= weights[i];
        if (r < 0) return candidates[i];
    }
    return candidates[candidates.length - 1];
}
