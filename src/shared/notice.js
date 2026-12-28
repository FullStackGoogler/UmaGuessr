// One-time popup: shows once per browser, then never again for the same id.
const PREFIX = 'umaguessr_notice_';

export function showOneTimeNotice({ id, title, html, button = 'Got it' }) {
    const key = PREFIX + id;
    try {
        if (localStorage.getItem(key)) return;
    } catch (e) {
        return; // storage unavailable: skip rather than nag on every visit
    }

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop open';
    backdrop.innerHTML = `
        <div class="modal" role="dialog" aria-modal="true" aria-labelledby="notice-title">
            <button class="modal-close" aria-label="Close">&#x2715;</button>
            <h2 id="notice-title">${title}</h2>
            <div class="howto-content">${html}</div>
            <div class="play-again-wrap">
                <button class="btn-primary">${button}</button>
            </div>
        </div>`;

    const dismiss = () => {
        try { localStorage.setItem(key, '1'); } catch (e) {}
        document.removeEventListener('keydown', onKey);
        backdrop.remove();
    };
    const onKey = (e) => { if (e.key === 'Escape') dismiss(); };

    backdrop.addEventListener('click', (e) => { if (e.target === backdrop) dismiss(); });
    backdrop.querySelector('.modal-close').addEventListener('click', dismiss);
    backdrop.querySelector('.btn-primary').addEventListener('click', dismiss);
    document.addEventListener('keydown', onKey);
    document.body.appendChild(backdrop);
}