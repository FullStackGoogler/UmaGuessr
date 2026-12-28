import { getTodayKeyEST, normalize, buildEmojiRow, showDataError } from '../shared/script.js';
import { resolveDaily, modeConfig, loadDailyHistory, fetchJsonOrNull } from '../shared/pools.js';
import { showOneTimeNotice } from '../shared/notice.js';
import { initTopbar } from '../shared/topbar.js';
import { initFooter } from '../shared/footer.js';

// ─── STATE ──────────────────────────────────────────────────

let allCards = [];
let skillsById = new Map(); // skill_id -> skill, for the gold skill hint
let dailyHistory = null;
let currentCard = null;
let cardImage = null;
let attempt = 0;
let selectedGuess = '';
let wrongGuesses = new Set();
let gameMode = null; // 'daily' | 'infinite'
let supportDailyComplete = false;
let lastWonAttempt = -1;

const MAX_ATTEMPTS = 6;
const SUPPORT_DAILY_KEY = 'umaguessr_support_daily';
const SUPPORT_STATS_KEY = 'umaguessr_support_stats';

const PIXEL_SIZES = [150, 100, 75, 50, 25, 15];

// ─── DATA LOADING ──────────────────────────────────────────────────

async function loadData() {
    try {
        const [res, skillsData, historyData] = await Promise.all([
            fetch('/assets/data/supportCards.json'),
            fetchJsonOrNull('/assets/data/skills.json'),
            loadDailyHistory()
        ]);
        allCards = await res.json();
        allCards = allCards.filter(modeConfig('support-card').filter);
        skillsById = new Map((skillsData || []).map(s => [s.skill_id, s]));
        dailyHistory = historyData;

        document.getElementById('loading').style.display = 'none';
        checkSupportDailyStatus();
        autoStart();
    } catch (e) {
        showDataError('Could not load support card data.');
    }
}

// ─── AUTO START ──────────────────────────────────────────────────

function autoStart() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'infinite') {
        startInfinite();
    } else if (supportDailyComplete) {
        showCompletedSupportDaily();
    } else {
        startSupportDaily();
    }
}

// ─── SUPPORT DAILY LOGIC ──────────────────────────────────────────────────

function getDailySupportCard() {
    return resolveDaily(modeConfig('support-card'), allCards, dailyHistory, getTodayKeyEST());
}

function checkSupportDailyStatus() {
    const key = getTodayKeyEST();
    const saved = getSupportDailySave();
    supportDailyComplete = !!(saved && saved.dateKey === key);
}

function getSupportDailySave() {
    try {
        const raw = localStorage.getItem(SUPPORT_DAILY_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
}

function saveSupportDailyResult(won, attemptNum) {
    const key = getTodayKeyEST();
    localStorage.setItem(SUPPORT_DAILY_KEY, JSON.stringify({
        dateKey: key,
        won,
        attemptNum,
        cardName: currentCard ? getCardDisplayName(currentCard) : 'Unknown'
    }));
}

// ─── CARD HELPERS ──────────────────────────────────────────────────

function getCardDisplayName(card) {
    return `[${card.card_title}] ${card.chara_name}`;
}

function getCardRarity(card) {
    const firstDigit = String(card.game_id)[0];
    const map = { '1': 'R', '2': 'SR', '3': 'SSR' };
    return map[firstDigit] || '?';
}

function getCardImageUrl(card) {
    return `https://assets.umaguessr.com/images/${card.game_id}.png`;
}

// ─── GAME START ──────────────────────────────────────────────────

function startSupportDaily() {
    gameMode = 'daily';
    currentCard = getDailySupportCard();
    if (!currentCard) return showDataError("Could not find today's card. Please try again later.");
    beginGame();
}

function startInfinite() {
    gameMode = 'infinite';
    currentCard = allCards[Math.floor(Math.random() * allCards.length)];
    beginGame();
}

function beginGame() {
    attempt = 0;
    selectedGuess = '';
    cardImage = null;
    wrongGuesses = new Set();

    document.getElementById('result-screen').style.display = 'none';
    document.getElementById('game-screen').style.display = 'block';
    document.getElementById('wrong-guesses').innerHTML = '';
    document.getElementById('guess-input').value = '';
    document.getElementById('guess-feedback').textContent = '';
    document.getElementById('guess-section').style.display = 'block';

    const badge = document.getElementById('mode-badge');
    badge.textContent = gameMode === 'daily' ? '🃏 Support Card Daily' : '∞ Infinite Mode';
    badge.className = 'mode-badge support-badge' + (gameMode === 'infinite' ? ' infinite' : '');
    badge.style.display = 'inline-flex';

    buildProgressDots();
    renderHints();
    loadCardImage(() => renderPixelatedCanvas(PIXEL_SIZES[0]));
}

function showCompletedSupportDaily() {
    const saved = getSupportDailySave();
    gameMode = 'daily';
    currentCard = getDailySupportCard();
    if (!currentCard) return showDataError("Could not find today's card. Please try again later.");
    attempt = saved.won ? saved.attemptNum - 1 : MAX_ATTEMPTS - 1;
    lastWonAttempt = saved.won ? saved.attemptNum : -1;
    showResult(saved.won, true);
}

// ─── IMAGE LOADING ──────────────────────────────────────────────────

function loadCardImage(onLoad) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
        cardImage = img;
        onLoad();
    };
    img.onerror = () => {
        console.error('Failed to load card image');
    };
    img.src = getCardImageUrl(currentCard);
}

// ─── PIXELATION ───────────────────────────────────────────────────────────────

function renderPixelatedCanvas(pixelSize) {
    const canvas = document.getElementById('card-canvas');
    if (!canvas || !cardImage) return;

    const W = 450;
    const H = 600;
    canvas.width = W;
    canvas.height = H;

    const ctx = canvas.getContext('2d');

    // Step 1: draw image at reduced size (pixelSize x proportional)
    const smallW = Math.ceil(W / pixelSize);
    const smallH = Math.ceil(H / pixelSize);

    // Draw tiny
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(cardImage, 0, 0, smallW, smallH);

    // Step 2: scale back up with no smoothing for blocky look
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(canvas, 0, 0, smallW, smallH, 0, 0, W, H);
}

// ─── GAME FLOW ──────────────────────────────────────────────────

function buildProgressDots() {
    const el = document.getElementById('progress-dots');
    el.innerHTML = '';
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
        const d = document.createElement('div');
        d.className = 'dot';
        d.id = `dot-${i}`;
        el.appendChild(d);
    }
}

function markDot(idx, type) {
    const d = document.getElementById(`dot-${idx}`);
    if (d) d.className = `dot ${type}`;
}

function lockedHint(remaining) {
    return `<div class="clue-content hint-locked">? — unlocks in ${remaining} guess${remaining === 1 ? '' : 'es'}</div>`;
}

// Gold skill(s) the card can give: icon + name, looked up by id in skills.json
function getGoldSkillsHTML(card) {
    const ids = card.gold_skills || [];
    if (!ids.length) return `<div class="clue-content">This card has no gold skill.</div>`;

    const skills = ids.map(id => skillsById.get(id)).filter(Boolean);
    if (!skills.length) return `<div class="clue-content">Could not load skill info.</div>`;

    return skills.map(s => `
        <div class="gold-skill" style="display:flex;align-items:center;gap:8px;margin-top:6px;">
            <img src="https://assets.umaguessr.com/skill-icons/${s.icon_id}.png" alt="" class="skill-icon-img" style="width:36px;height:36px;flex:none;" />
            <span class="clue-content">${s.skill_name}</span>
        </div>`).join('');
}

function renderHints() {
    const hintsContainer = document.getElementById('hints-container');
    const typingUnlocked = attempt >= 2;
    const goldUnlocked = attempt >= 4;

    const typing = typingUnlocked ? currentCard.typing : null;

    const goldContent = goldUnlocked ? getGoldSkillsHTML(currentCard) : lockedHint(4 - attempt);

    const typingContent = typingUnlocked
        ? `<img src="/assets/support-type/${typing}.png" alt="${typing}" class="hint-img" />`
        : lockedHint(2 - attempt);
   
    hintsContainer.innerHTML = `
        <div class="clue-card">
            <div class="clue-row">
                <div>
                    <div class="clue-label">Typing</div>
                    ${typingContent}
                </div>
                <div>
                    <div class="clue-label">Gold Skill</div>
                    ${goldContent}
                </div>
            </div>
        </div>
    `;
}

function submitGuess() {
    const input = document.getElementById('guess-input').value.trim();
    const guess = selectedGuess || input;
    const feedback = document.getElementById('guess-feedback');

    if (!guess) return;

    const normalizedGuess = normalize(guess);

    // Duplicate guess check
    if (wrongGuesses.has(normalizedGuess)) {
        feedback.textContent = 'You already guessed that!';
        return;
    }

    feedback.textContent = '';

    const correctName = normalize(getCardDisplayName(currentCard));

    if (normalizedGuess === correctName) {
        markDot(attempt, 'correct');
        showResult(true);
    } else {
        markDot(attempt, 'used');
        wrongGuesses.add(normalizedGuess);
        addWrongGuess(guess);
        attempt++;
        document.getElementById('guess-input').value = '';
        selectedGuess = '';
        closeAutocomplete();

        if (attempt >= MAX_ATTEMPTS) {
            showResult(false);
        } else {
            renderPixelatedCanvas(PIXEL_SIZES[attempt]);
            renderHints();
        }
    }
}

function skipAttempt() {
    markDot(attempt, 'used');
    attempt++;
    document.getElementById('guess-input').value = '';
    document.getElementById('guess-feedback').textContent = '';
    selectedGuess = '';
    closeAutocomplete();

    if (attempt >= MAX_ATTEMPTS) {
        showResult(false);
    } else {
        renderPixelatedCanvas(PIXEL_SIZES[attempt]);
        renderHints();
    }
}

function addWrongGuess(name) {
    const wrap = document.getElementById('wrong-guesses');
    const tag = document.createElement('span');
    tag.className = 'wrong-tag';
    tag.textContent = name;
    wrap.appendChild(tag);
}

function showResult(correct, isReplay = false) {
    lastWonAttempt = correct ? attempt + 1 : -1;

    if (!isReplay && gameMode === 'daily') {
        recordSupportResult(correct, correct ? attempt + 1 : 6);
        saveSupportDailyResult(correct, correct ? attempt + 1 : 6);
        supportDailyComplete = true;
    }

    document.getElementById('game-screen').style.display = 'none';
    document.getElementById('guess-section').style.display = 'none';
    document.getElementById('result-screen').style.display = 'block';

    const bannerClass = correct ? 'correct' : 'wrong';
    const bannerTitle = correct ? `Correct! 🎉` : `The answer was...`;
    const bannerSub = correct ? `You got it on attempt ${attempt + 1}!` : '';
    const modeTag = gameMode === 'daily'
        ? `<div class="result-mode-tag support-tag">🃏 Support Card Daily</div>`
        : `<div class="result-mode-tag infinite">∞ Infinite Mode</div>`;

    const umaSave = getUmaDailySave();
    const skillSave = getSkillDailySave();
    const umaDoneToday = umaSave && umaSave.dateKey === getTodayKeyEST();
    const skillDoneToday = skillSave && skillSave.dateKey === getTodayKeyEST();

    const dailyFooterHTML = gameMode === 'daily' ? `
        <div class="result-countdown">
            <div class="result-countdown-label">Next daily in</div>
            <div class="countdown-val result-countdown-val">--:--:--</div>
        </div>
        <div class="result-actions">
            <button id="share-btn" class="btn-share">Share</button>
            ${!umaDoneToday ? `<button id="play-uma-btn" class="btn-other-daily">🐎 Uma Musume Daily</button>` : ''}
            ${!skillDoneToday ? `<button id="play-skill-btn" class="btn-other-daily">🎯 Skill Daily</button>` : ''}
            <button id="play-infinite-btn" class="btn-other-daily">∞ Infinite Mode</button>
        </div>` : `
        <div class="result-actions">
            <button id="play-infinite-btn" class="btn-other-daily">∞ Play Again</button>
        </div>`;

    document.getElementById('result-card').innerHTML = `
        ${modeTag}
        <div class="result-banner ${bannerClass}">
            <h2>${bannerTitle}</h2>
            ${bannerSub ? `<p>${bannerSub}</p>` : ''}
        </div>
        <div class="result-card-img-wrap">
            <canvas id="result-card-canvas" width="450" height="600" class="reveal-card-img"></canvas>
        </div>
        <div class="result-card-name">
            <h3>${getCardDisplayName(currentCard)}</h3>
            <p class="result-card-meta">${getCardRarity(currentCard)} · ${currentCard.typing}</p>
        </div>
        ${correct ? '' : `<div class="result-banner wrong result-banner-bottom"><p>Better luck next time!</p></div>`}
        ${dailyFooterHTML}
    `;

    // Draw full image onto result canvas using cached cardImage
    const resultCanvas = document.getElementById('result-card-canvas');
    if (resultCanvas && cardImage) {
        const ctx = resultCanvas.getContext('2d');
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(cardImage, 0, 0, 450, 600);
    } else if (resultCanvas && !cardImage) {
        // isReplay case — image wasn't loaded during this session, fetch it
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            const ctx = resultCanvas.getContext('2d');
            ctx.imageSmoothingEnabled = true;
            ctx.drawImage(img, 0, 0, 450, 600);
        };
        img.src = getCardImageUrl(currentCard);
    }

    const shareBtn = document.getElementById('share-btn');
    if (shareBtn) shareBtn.addEventListener('click', shareResult);

    const playUmaBtn = document.getElementById('play-uma-btn');
    if (playUmaBtn) playUmaBtn.addEventListener('click', () => { window.location.href = '/uma'; });

    const playSkillBtn = document.getElementById('play-skill-btn');
    if (playSkillBtn) playSkillBtn.addEventListener('click', () => { window.location.href = '/skill'; });

    const playInfiniteBtn = document.getElementById('play-infinite-btn');
    if (playInfiniteBtn) playInfiniteBtn.addEventListener('click', () => { window.location.href = '/support?mode=infinite'; });
}

function getUmaDailySave() {
    try {
        const raw = localStorage.getItem('umaguessr_uma_daily');
        return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
}

function getSkillDailySave() {
    try {
        const raw = localStorage.getItem('umaguessr_skill_daily');
        return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
}

// ─── SHARE ──────────────────────────────────────────────────

function generateShareText() {
    const date = getTodayKeyEST().split('-').reverse().join('/').replace(/(\d+)\/(\d+)\/(\d+)/, '$2/$1/$3');
    let supportLine = `\n🃏 ${buildEmojiRow(lastWonAttempt, MAX_ATTEMPTS)}`;

    const umaSave = getUmaDailySave();
    const skillSave = getSkillDailySave();
    const umaDoneToday = umaSave && umaSave.dateKey === getTodayKeyEST();
    const skillDoneToday = skillSave && skillSave.dateKey === getTodayKeyEST();

    let umaLine = '';
    let skillLine = '';

    if (umaDoneToday) {
        umaLine = `\n🐎 ${buildEmojiRow(umaSave.won ? umaSave.attemptNum : -1, MAX_ATTEMPTS)}`;
    }
    if (skillDoneToday) {
        skillLine = `\n🎯 ${buildEmojiRow(skillSave.won ? skillSave.attemptNum : -1, MAX_ATTEMPTS)}`;
    }

    return `UmaGuessr ${date}${umaLine}${supportLine}${skillLine}\n\nhttps://www.umaguessr.com`;
}

async function shareResult() {
    const text = generateShareText();
    try {
        await navigator.clipboard.writeText(text);
        const btn = document.getElementById('share-btn');
        btn.textContent = 'Copied!';
        setTimeout(() => btn.textContent = 'Share', 2000);
    } catch (e) {
        prompt('Copy this to share:', text);
    }
}

// ─── STATS ──────────────────────────────────────────────────

function loadSupportStats() {
    try {
        const raw = localStorage.getItem(SUPPORT_STATS_KEY);
        if (raw) return JSON.parse(raw);
    } catch (e) {}
    return { played: 0, wins: 0, streak: 0, maxStreak: 0, dist: [0, 0, 0, 0, 0, 0, 0] };
}

function saveSupportStats(s) {
    localStorage.setItem(SUPPORT_STATS_KEY, JSON.stringify(s));
}

function recordSupportResult(won, attemptNum) {
    const s = loadSupportStats();
    s.played++;
    if (won) {
        s.wins++;
        s.streak++;
        if (s.streak > s.maxStreak) s.maxStreak = s.streak;
        s.dist[attemptNum] = (s.dist[attemptNum] || 0) + 1;
    } else {
        s.streak = 0;
        s.losses = (s.losses || 0) + 1;
    }
    saveSupportStats(s);
}

// ─── AUTOCOMPLETE ──────────────────────────────────────────────────

const guessInput = document.getElementById('guess-input');
const acList = document.getElementById('autocomplete-list');
let acIndex = -1;

guessInput.addEventListener('input', () => {
    selectedGuess = '';
    const val = normalize(guessInput.value);
    document.getElementById('guess-feedback').textContent = '';
    if (!val || allCards.length === 0) { closeAutocomplete(); return; }

    const matches = allCards.filter(c =>
        {
            const displayName = getCardDisplayName(c);
            return normalize(displayName).includes(val) && !wrongGuesses.has(normalize(displayName));
        })
        .slice(0, 8);

    if (!matches.length) { closeAutocomplete(); return; }

    acList.innerHTML = '';
    acIndex = -1;
    matches.forEach((c) => {
        const displayName = getCardDisplayName(c);
        const item = document.createElement('div');
        item.className = 'autocomplete-item';
        item.innerHTML = `<span>${displayName}</span>`;
        item.addEventListener('mousedown', () => selectAC(displayName));
        acList.appendChild(item);
    });
    acList.classList.add('open');
});

guessInput.addEventListener('keydown', e => {
    const items = acList.querySelectorAll('.autocomplete-item');
    if (e.key === 'ArrowDown') {
        acIndex = Math.min(acIndex + 1, items.length - 1);
        updateACHighlight(items);
        e.preventDefault();
    } else if (e.key === 'ArrowUp') {
        acIndex = Math.max(acIndex - 1, 0);
        updateACHighlight(items);
        e.preventDefault();
    } else if (e.key === 'Enter') {
        if (acIndex >= 0 && items[acIndex]) {
            selectAC(items[acIndex].querySelector('span').textContent);
        } else {
            submitGuess();
        }
        e.preventDefault();
    } else if (e.key === 'Escape') {
        closeAutocomplete();
    }
});

function updateACHighlight(items) {
    items.forEach((el, i) => el.classList.toggle('selected', i === acIndex));
}

function selectAC(name) {
    selectedGuess = name;
    guessInput.value = name;
    closeAutocomplete();
}

function closeAutocomplete() {
    acList.classList.remove('open');
    acList.innerHTML = '';
    acIndex = -1;
}

document.addEventListener('click', e => {
    if (!e.target.closest('.guess-wrap')) closeAutocomplete();
});

// ─── INIT ──────────────────────────────────────────────────

async function init() {
    await initTopbar({
        subtitle: 'Guess the support card from the image',
        showStats: true,
        showCountdown: true,
        onDayRollover: () => checkSupportDailyStatus(),
    });

    initFooter();

    document.getElementById('guess-btn').addEventListener('click', submitGuess);
    document.getElementById('skip-btn').addEventListener('click', skipAttempt);

    await loadData();

    showOneTimeNotice({
        id: 'support-ssr-overhaul-2026-12',
        title: 'Support Card Daily Overhaul',
        html: `
            <div class="notice-body">
                <p>I have decided to only include <strong>SSRs</strong> for the foreseeable future, for two reasons:</p>
                <ul class="update-list">
                    <li>Global is coming to a point where people will run full SSR decks, so SRs and Rs only become more and more irrelevant, making it harder to recognize newer releases.</li>
                    <li>This also helps reduce the options so you'll see newer cards a bit more frequently.</li>
                </ul>
                <p>Because everything is an SSR now, the hints have been adjusted accordingly:</p>
                <ul class="update-list">
                    <li><strong>1st Hint</strong> – Typing</li>
                    <li><strong>2nd Hint</strong> – The Gold Skill(s) that can be given</li>
                </ul>
            </div>`,
    });
}

init();
