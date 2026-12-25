/**
 * Deterministic Script-First Pre-Filter (Tier 1).
 * Works identically in Node.js and modern browsers (0 dependencies).
 */

export function mulberry32(seed) {
  let t = seed >>> 0;
  return function next() {
    t += 0x6d2b79f5;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateSyntheticIssues(count = 250, seed = 20261225) {
  const rand = mulberry32(seed);
  const repos = [
    'stellar-ops/treasury-api',
    'defi-core/router-sdk',
    'oss-grants/indexer-node',
    'web3-ui/wallet-modal',
    'chain-qa/contract-cli',
  ];
  const langs = ['TypeScript', 'Rust', 'Python', 'Go'];
  const noiseBodies = [
    'Lorem ipsum boilerplate stack trace with verbose metadata and redundant environment dump. '.repeat(24),
    'Bot status report generated automatically every 6 hours with full dependency graph JSON. '.repeat(26),
  ];

  const issues = [];
  for (let i = 0; i < count; i++) {
    const bucket = rand();
    const isStale = bucket < 0.22;
    const isAssigned = bucket >= 0.22 && bucket < 0.45;
    const hasCompetingPr = bucket >= 0.45 && bucket < 0.7;
    const isSpam = bucket >= 0.7 && bucket < 0.93;
    const rewardUsd = isSpam ? 0 : [150, 250, 400, 600][Math.floor(rand() * 4)];
    const daysAgo = isStale ? 65 + Math.floor(rand() * 120) : Math.floor(rand() * 10);
    const updatedAt = new Date(Date.UTC(2026, 11, 25 - daysAgo)).toISOString();
    const commentsCount = isSpam ? 40 + Math.floor(rand() * 80) : Math.floor(rand() * 4);

    issues.push({
      id: 100000 + i,
      node_id: `I_kwDO_${seed}_${i}`,
      repository_url: `https://api.github.com/repos/${repos[Math.floor(rand() * repos.length)]}`,
      number: 100 + i,
      title: isSpam
        ? `FREE AIRDROP / Unverified label bounty #${i}`
        : `Fix deterministic retry bug in worker module #${i}`,
      state: 'open',
      language: langs[Math.floor(rand() * langs.length)],
      assignee: isAssigned ? { login: `dev_${i}`, id: 5000 + i, avatar_url: `https://avatars.example/${i}` } : null,
      assignees: isAssigned ? [{ login: `dev_${i}` }] : [],
      linked_prs: hasCompetingPr ? [{ number: 2000 + i, state: 'open' }] : [],
      labels: isSpam
        ? [{ name: 'bounty', color: 'ff0000' }]
        : [{ name: 'verified-payout', color: '00ff00' }, { name: 'medium', color: '0088ff' }],
      comments: commentsCount,
      updated_at: updatedAt,
      reward_usd: rewardUsd,
      body: noiseBodies[i % noiseBodies.length],
      reactions: { total_count: Math.floor(rand() * 5), '+1': Math.floor(rand() * 3), heart: 0 },
      user: { login: `reporter_${i}`, type: isSpam ? 'Bot' : 'User', site_admin: false },
    });
  }
  return issues;
}

/**
 * Normalize either synthetic issues or real GitHub REST API issues and filter deterministically.
 */
export function prefilterIssues(issues, options = {}) {
  const {
    maxAgeDays = 30,
    minRewardUsd = 100,
    referenceDateIso = '2026-12-25T21:00:00Z',
    pricePerMillionInputTokensUsd = 3.0,
  } = options;

  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const refMs = Date.parse(referenceDateIso);
  const cutoffMs = refMs - maxAgeDays * 86400 * 1000;

  const rawJson = JSON.stringify(issues);
  const rawBytes = new TextEncoder().encode(rawJson).length;

  const dropped = { stale: 0, assigned: 0, competing_pr: 0, spam_or_unpaid: 0 };
  const kept = [];

  for (const item of issues) {
    const updatedMs = Date.parse(item.updated_at || '');
    const repo = item.repo || String(item.repository_url || '').replace('https://api.github.com/repos/', '') || 'unknown/repo';
    const hasAssignee = Boolean(item.assignee) || (Array.isArray(item.assignees) && item.assignees.length > 0);
    const hasCompetingPr = Array.isArray(item.linked_prs) && item.linked_prs.length > 0;
    const rewardUsd = Number(item.reward_usd ?? 0);
    const labels = (item.labels || []).map((l) => (typeof l === 'string' ? l : l.name || '').toLowerCase());
    const looksSpam = labels.includes('bounty') && !labels.includes('verified-payout') && rewardUsd < minRewardUsd;

    if (Number.isFinite(updatedMs) && updatedMs < cutoffMs) {
      dropped.stale++;
      continue;
    }
    if (hasAssignee) {
      dropped.assigned++;
      continue;
    }
    if (hasCompetingPr) {
      dropped.competing_pr++;
      continue;
    }
    if (looksSpam || rewardUsd < minRewardUsd) {
      dropped.spam_or_unpaid++;
      continue;
    }

    kept.push({
      repo,
      number: item.number,
      title: String(item.title || '').slice(0, 100),
      lang: item.language || 'Unknown',
      rewardUsd,
      comments: Number(item.comments ?? 0),
      updated: String(item.updated_at || '').slice(0, 10),
    });
  }

  const filteredJson = JSON.stringify(kept);
  const filteredBytes = new TextEncoder().encode(filteredJson).length;
  const naiveTokens = Math.ceil(rawBytes / 4);
  const filteredTokens = Math.ceil(filteredBytes / 4);
  const reductionPercent = rawBytes > 0 ? Number((((rawBytes - filteredBytes) / rawBytes) * 100).toFixed(2)) : 0;
  const compressionRatio = filteredBytes > 0 ? Number((rawBytes / filteredBytes).toFixed(1)) : 0;
  const runtimeMs = Number(((typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0).toFixed(3));

  return {
    totalIssues: issues.length,
    kept,
    dropped,
    metrics: {
      naiveBytes: rawBytes,
      prefilteredBytes: filteredBytes,
      naiveTokens,
      prefilteredTokens: filteredTokens,
      reductionPercent,
      compressionRatio,
      naiveCostPerRunUsd: Number(((naiveTokens / 1e6) * pricePerMillionInputTokensUsd).toFixed(5)),
      prefilteredCostPerRunUsd: Number(((filteredTokens / 1e6) * pricePerMillionInputTokensUsd).toFixed(5)),
      runtimeMs,
    },
  };
}
