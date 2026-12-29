// Starts the "Update daily history" GitHub workflow on a Cloudflare cron schedule.
// The workflow itself (script, commit, deploy) is unchanged; this only presses "Run workflow".

const OWNER = 'FullStackGoogler';
const REPO = 'UmaGuessr';
const WORKFLOW_FILE = 'daily-history.yml';
const BRANCH = 'main';

export async function dispatch(env, fetchFn = fetch) {
    const res = await fetchFn(
        `https://api.github.com/repos/${OWNER}/${REPO}/actions/workflows/${WORKFLOW_FILE}/dispatches`,
        {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${env.GITHUB_TOKEN}`,
                Accept: 'application/vnd.github+json',
                'X-GitHub-Api-Version': '2022-11-28',
                'User-Agent': 'umaguessr-history-trigger', // GitHub rejects requests without one
            },
            body: JSON.stringify({ ref: BRANCH }),
        }
    );
    // GitHub answers 204 No Content when the run was queued
    if (res.status !== 204) {
        throw new Error(`workflow dispatch failed: ${res.status} ${await res.text()}`);
    }
    console.log(`dispatched ${WORKFLOW_FILE} on ${BRANCH}`);
}

export default {
    async scheduled(event, env, ctx) {
        ctx.waitUntil(dispatch(env));
    },
};
