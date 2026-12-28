// Appends rows to public/assets/data/daily-history.json until it covers today + LOOKAHEAD_DAYS.
import { readFile, writeFile } from 'node:fs/promises';
import { pickDaily, addDays, todayKeyEST } from '../../src/shared/picker.js';
import { MODES } from '../../src/shared/pools.js';

const DATA_DIR = 'public/assets/data';
const HISTORY_PATH = `${DATA_DIR}/daily-history.json`;
const LOOKAHEAD_DAYS = 3;

const loadJson = async (p) => JSON.parse(await readFile(p, 'utf8'));

async function main() {
    // Match the file's existing style so the diff only ever shows the new rows
    const raw = await readFile(HISTORY_PATH, 'utf8');
    const history = JSON.parse(raw);
    const eol = raw.includes('\r\n') ? '\r\n' : '\n';
    const indent = raw.match(/\n([ \t]+)\{/)?.[1] ?? '    ';
    const endsWithNewline = raw.endsWith('\n');
    history.sort((a, b) => a.date.localeCompare(b.date));

    const today = todayKeyEST();
    const target = addDays(today, LOOKAHEAD_DAYS);
    const last = history.at(-1).date;
    if (last < today) console.warn(`warning: history was behind (last row ${last}, today ${today})`);

    const pools = {};
    for (const m of MODES) {
        pools[m.mode] = (await loadJson(`${DATA_DIR}/${m.file}`)).filter(m.filter).map(m.toEntry);
    }

    console.log('pool sizes: ' + MODES.map((m) => `${m.mode} ${pools[m.mode].length}`).join(', '));

    let added = 0;
    for (let d = addDays(last, 1); d <= target; d = addDays(d, 1)) {
        const names = {};
        const ids = {};
        for (const m of MODES) {
            const pick = pickDaily({
                pool: pools[m.mode], history, idKey: m.idKey, dateKey: d, mode: m.mode,
            });
            if (!pick) throw new Error(`no eligible ${m.mode} entries for ${d}`);
            names[m.nameKey] = pick.name;
            ids[m.idKey] = pick.id;
        }
        history.push({ date: d, ...names, ...ids });
        console.log(`${d}: ${Object.values(names).join(' | ')}`);
        added++;
    }

    if (added === 0) return console.log(`up to date through ${last}`);
    const out = JSON.stringify(history, null, indent).replace(/\n/g, eol) + (endsWithNewline ? eol : '');
    await writeFile(HISTORY_PATH, out);
    console.log(`added ${added} row(s)`);
}

main().catch((e) => { console.error(e); process.exit(1); });