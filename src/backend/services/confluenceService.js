import api, { route } from '@forge/api';

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

export function decodeHtmlEntities(text) {
  if (!text) return '';
  return String(text)
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = parseInt(dec, 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    })
    .replace(/&([a-z]+);/gi, (full, name) => NAMED_ENTITIES[name.toLowerCase()] ?? full);
}

export function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function isGeneratedPatchQuestPage(title, bodyOrExcerpt = '') {
  return (
    /^\s*\[PatchQuest Release Report\]/i.test(String(title || '')) ||
    /PatchQuest Release Readiness Sign-Off/i.test(String(bodyOrExcerpt || ''))
  );
}

function cleanExcerpt(text) {
  if (!text) return '';
  const withSeparators = String(text)
    .replace(/@@@hl@@@|@@@endhl@@@/g, '')
    .replace(/<\/(td|th|li|p|div|tr|h[1-6])>/gi, ' · ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return decodeHtmlEntities(withSeparators)
    .replace(/\s+/g, ' ')
    .replace(/(?:\s*·\s*)+/g, ' · ')
    .replace(/^[\s·]+|[\s·]+$/g, '')
    .trim();
}

function sanitizeCqlTerm(input) {
  return String(input || '')
    .replace(/["'\\]/g, ' ')
    .replace(/[(){}[\]*?~^:!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractDomainTerms(cleanQuery, maxTerms = 6) {
  const tokens = cleanQuery
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !/^\d+$/.test(t));

  const unique = [];
  const seen = new Set();
  for (const token of tokens) {
    const lower = token.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      unique.push(token);
      if (unique.length >= maxTerms) break;
    }
  }
  return unique;
}

export function filterRelevantSpecs(items, domainTerms, limit = 5) {
  const eligible = (Array.isArray(items) ? items : []).filter(
    (item) => !isGeneratedPatchQuestPage(item?.title, item?.excerpt)
  );
  const terms = Array.isArray(domainTerms) ? domainTerms.filter(Boolean) : [];
  if (terms.length === 0) {
    return eligible.slice(0, limit);
  }

  const minScore = terms.length >= 2 ? 2 : 1;
  const scored = [];

  for (const item of eligible) {
    const titleLower = String(item?.title || '').toLowerCase();
    const bodyLower = String(item?.excerpt || '').toLowerCase();
    let score = 0;

    for (const term of terms) {
      const t = term.toLowerCase();
      if (titleLower.includes(t)) score += 3;
      if (bodyLower.includes(t)) score += 1;
    }

    if (score >= minScore) {
      scored.push({ ...item, _score: score });
    }
  }

  scored.sort((a, b) => b._score - a._score);
  return scored.slice(0, limit).map(({ _score, ...rest }) => rest);
}

function buildPageUrl(baseUrl, relPath) {
  const rel = relPath || '';
  if (!rel) return '';
  if (/^https?:\/\//i.test(rel)) return rel;
  if (!baseUrl) return rel;
  const cleanBase = baseUrl.replace(/\/$/, '');
  const cleanRel = rel.startsWith('/') ? rel : `/${rel}`;
  return cleanBase.endsWith('/wiki') || !cleanRel.startsWith('/wiki')
    ? `${cleanBase}${cleanRel}`
    : `${cleanBase.replace(/\/wiki$/, '')}${cleanRel}`;
}

export function buildExcerptSnippet(plainText, terms = [], maxLen = 180) {
  if (!plainText) return '';
  const lower = plainText.toLowerCase();
  let matchIdx = -1;
  for (const term of terms) {
    const idx = lower.indexOf(term.toLowerCase());
    if (idx !== -1 && (matchIdx === -1 || idx < matchIdx)) {
      matchIdx = idx;
    }
  }
  if (matchIdx <= 0) {
    return plainText.slice(0, maxLen).trim();
  }
  let start = Math.max(0, matchIdx - 40);
  if (start > 0 && !/\s/.test(plainText[start - 1])) {
    const nextSpace = plainText.indexOf(' ', start);
    if (nextSpace !== -1 && nextSpace < matchIdx) {
      start = nextSpace + 1;
    }
  }
  const slice = plainText.slice(start, start + maxLen).trim();
  return start > 0 ? `...${slice}` : slice;
}

async function fetchRecentPagesFallback(terms, limit, { spaceId = '', asApp = false } = {}) {
  const client = asApp ? api.asApp() : api.asUser();
  const endpoint = spaceId
    ? route`/wiki/api/v2/pages?space-id=${spaceId}&limit=25&body-format=storage&sort=-modified-date`
    : route`/wiki/api/v2/pages?limit=25&body-format=storage&sort=-modified-date`;
  const response = await client.requestConfluence(endpoint, {
    headers: { Accept: 'application/json' },
  });

  if (response.status === 401 || response.status === 403) {
    return {
      items: [],
      warning:
        'PatchQuest is not authorized for Confluence on this site. Ask a site admin to install/authorize PatchQuest on Confluence.',
    };
  }

  if (!response.ok) {
    return { items: [], warning: null };
  }

  const data = await response.json();
  const baseUrl = data?._links?.base || '';
  const pages = Array.isArray(data?.results) ? data.results : [];

  const candidates = pages.map((page) => {
    const title = page?.title || 'Untitled Confluence Spec';
    const bodyText = cleanExcerpt(page?.body?.storage?.value || '');
    return {
      id: String(page?.id || ''),
      title,
      space: String(page?.spaceId || ''),
      url: buildPageUrl(baseUrl, page?._links?.webui),
      excerpt: buildExcerptSnippet(bodyText, terms, 180),
      _fullText: bodyText,
    };
  });

  const minScore = terms.length >= 2 ? 2 : 1;
  const scored = [];
  for (const cand of candidates) {
    if (isGeneratedPatchQuestPage(cand.title, cand._fullText)) {
      continue;
    }
    const titleLower = cand.title.toLowerCase();
    const bodyLower = cand._fullText.toLowerCase();
    let score = 0;
    for (const term of terms) {
      const t = term.toLowerCase();
      if (titleLower.includes(t)) score += 3;
      if (bodyLower.includes(t)) score += 1;
    }
    if (score >= minScore) {
      const { _fullText, ...rest } = cand;
      scored.push({ ...rest, _score: score });
    }
  }

  scored.sort((a, b) => b._score - a._score);
  return {
    items: scored.slice(0, limit).map(({ _score, ...rest }) => rest),
    warning: null,
  };
}

export async function searchSpecs({ query, spaceKey, spaceId = '', limit = 5, asApp = false }) {
  const cleanQuery = sanitizeCqlTerm(query);
  if (!cleanQuery) {
    return { items: [], warning: null };
  }

  const domainTerms = extractDomainTerms(cleanQuery, 6);
  const searchTerms = domainTerms.length > 0 ? domainTerms : [cleanQuery];
  const orClause = searchTerms
    .map((t) => `title ~ "${t}" OR text ~ "${t}"`)
    .join(' OR ');

  const cleanSpace = sanitizeCqlTerm(spaceKey);
  const cql = cleanSpace
    ? `type = "page" AND space = "${cleanSpace}" AND (${orClause})`
    : `type = "page" AND (${orClause})`;

  const client = asApp ? api.asApp() : api.asUser();
  let cqlItems = [];
  let warning = null;

  try {
    const response = await client.requestConfluence(
      route`/wiki/rest/api/search?cql=${cql}&limit=${limit * 2}&excerpt=highlight`,
      {
        headers: { Accept: 'application/json' },
      }
    );

    if (response.status === 401 || response.status === 403) {
      return {
        items: [],
        warning:
          'PatchQuest is not authorized for Confluence on this site. Ask a site admin to install/authorize PatchQuest on Confluence.',
      };
    }

    if (response.ok) {
      const data = await response.json();
      const baseUrl = data?._links?.base || '';
      const rawResults = Array.isArray(data?.results) ? data.results : [];

      const rawItems = rawResults.map((r) => ({
        id: String(r?.content?.id || r?.id || ''),
        title: decodeHtmlEntities(r?.title || r?.content?.title || 'Untitled Confluence Spec'),
        space: r?.resultGlobalContainer?.title || r?.content?.space?.key || '',
        url: buildPageUrl(baseUrl, r?.url || r?.content?._links?.webui),
        excerpt: cleanExcerpt(r?.excerpt),
      }));

      cqlItems = filterRelevantSpecs(rawItems, searchTerms, limit);
    } else {
      const errText = await response.text();
      warning = `Confluence CQL search status (${response.status}): ${errText.slice(0, 100)}`;
    }
  } catch (err) {
    const msg = String(err?.message || err || '');
    if (msg.includes('403') || msg.toLowerCase().includes('not installed')) {
      return {
        items: [],
        warning:
          'PatchQuest is not authorized for Confluence on this site. Ask a site admin to install/authorize PatchQuest on Confluence.',
      };
    }
    warning = `Confluence search error: ${msg.slice(0, 120)}`;
  }

  if (cqlItems.length >= limit) {
    return { items: cqlItems.slice(0, limit), warning: null };
  }

  try {
    const fallback = await fetchRecentPagesFallback(searchTerms, limit, { spaceId, asApp });
    if (fallback.warning && cqlItems.length === 0) {
      return { items: [], warning: fallback.warning };
    }

    const merged = [...cqlItems];
    const seenKeys = new Set(cqlItems.map((i) => i.id || i.url || i.title));

    for (const item of fallback.items) {
      const dedupeKey = item.id || item.url || item.title;
      if (!seenKeys.has(dedupeKey)) {
        seenKeys.add(dedupeKey);
        merged.push(item);
      }
      if (merged.length >= limit) break;
    }

    return {
      items: merged.slice(0, limit),
      warning: merged.length > 0 ? null : warning,
    };
  } catch {
    return { items: cqlItems, warning: cqlItems.length > 0 ? null : warning };
  }
}

export function buildDraftSpecHtml({ issueKey, summary, description, rationale }) {
  return [
    `<p><strong>Generated by PatchQuest Bug Court</strong> for Jira issue <code>${escapeHtml(
      issueKey
    )}</code> (ruled <strong>DESIGN_GAP</strong>).</p>`,
    `<h2>1. Problem Statement</h2>`,
    `<p>${escapeHtml(summary || 'Missing specification rule')}</p>`,
    `<h2>2. Reported Behavior &amp; Triage Findings</h2>`,
    `<p>${escapeHtml(description || 'No additional issue description provided.')}</p>`,
    `<p><em>Bug Court Note:</em> ${escapeHtml(
      rationale || 'No matching Confluence specification was found for this edge case.'
    )}</p>`,
    `<h2>3. Open Design Questions</h2>`,
    `<ul><li>What is the intended behavior for this edge case?</li><li>Are there any error messages, limits, or fallback states required?</li></ul>`,
    `<h2>4. Acceptance Criteria (Draft)</h2>`,
    `<ul><li>[ ] Product &amp; Engineering agree on the rule above</li><li>[ ] QA verification quest updated to match this spec</li></ul>`,
  ].join('');
}

export function buildReleaseReportHtml({
  projectKey,
  hpPercent,
  shipReady = null,
  bossPhase,
  bossProfile,
  counts = {},
  debuffs = [],
  threats = [],
  publishedAt,
  settings = null,
}) {
  const realBugW = settings?.hpWeights?.realBug ?? 25;
  const designGapW = settings?.hpWeights?.designGap ?? 15;
  const questW = settings?.hpWeights?.quest ?? 15;
  const isReady =
    shipReady !== null
      ? Boolean(shipReady)
      : hpPercent === 0 && (counts?.untriagedBugCount ?? 0) === 0;
  const customReady = settings?.shipReadyBanner && settings.shipReadyBanner !== 'Ready to ship.'
    ? settings.shipReadyBanner
    : 'Ship with confidence!';
  const gateStatus = isReady ? `READY — ${customReady}` : `BLOCKED (${bossPhase})`;
  const debuffRows =
    debuffs.length > 0
      ? debuffs
          .map((d) => `<li><strong>${escapeHtml(d.label)}</strong>: ${escapeHtml(d.detail)}</li>`)
          .join('')
      : '<li>None</li>';

  const threatRows =
    threats.length > 0
      ? threats
          .map(
            (t) =>
              `<tr><td><code>${escapeHtml(t.issueKey)}</code></td><td>${escapeHtml(
                t.summary
              )}</td><td>${escapeHtml(t.verdict)}</td><td>${escapeHtml(
                t.questStatus
              )} (${escapeHtml(t.questProgress)})</td><td>${escapeHtml(t.priority)}</td></tr>`
          )
          .join('')
      : '<tr><td colspan="5">No active threats remaining.</td></tr>';

  return [
    `<p><strong>PatchQuest Release Readiness Sign-Off</strong> for project <code>${escapeHtml(
      projectKey
    )}</code> — Published at ${escapeHtml(publishedAt || new Date().toISOString())}</p>`,
    `<h2>Ship Gate: ${escapeHtml(gateStatus)}</h2>`,
    `<p><strong>Active Patch Boss:</strong> ${escapeHtml(bossProfile?.name || 'Patch Boss')} (HP: <strong>${escapeHtml(
      String(hpPercent)
    )}%</strong>)</p>`,
    `<ul>`,
    `<li>Open Real Bugs (-${escapeHtml(String(realBugW))} HP each): <strong>${escapeHtml(String(counts.realBugCount ?? 0))}</strong></li>`,
    `<li>Open Design Gaps (-${escapeHtml(String(designGapW))} HP each): <strong>${escapeHtml(String(counts.designGapCount ?? 0))}</strong></li>`,
    `<li>Remaining QA Quests (-${escapeHtml(String(questW))} HP each): <strong>${escapeHtml(String(counts.openQuestCount ?? 0))}</strong></li>`,
    `<li>Untriaged Open Bugs: <strong>${escapeHtml(String(counts.untriagedBugCount ?? 0))}</strong></li>`,
    `</ul>`,
    `<h3>Risk Debuffs</h3>`,
    `<ul>${debuffRows}</ul>`,
    `<h3>Active Threats &amp; QA Quests</h3>`,
    `<table><thead><tr><th>Issue</th><th>Summary</th><th>Bug Court Verdict</th><th>Quest Status</th><th>Priority</th></tr></thead><tbody>${threatRows}</tbody></table>`,
  ].join('');
}

export async function listSpaces({ asApp = false } = {}) {
  const client = asApp ? api.asApp() : api.asUser();
  try {
    const response = await client.requestConfluence(route`/wiki/api/v2/spaces?limit=25`, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return [];
    const data = await response.json();
    const raw = Array.isArray(data?.results) ? data.results : [];
    return raw
      .map((s) => ({
        id: String(s.id),
        key: s.key || '',
        name: s.name || s.key || String(s.id),
        type: s.type || '',
      }))
      .sort((a, b) => {
        const aTeam = a.type === 'global' || !a.key.startsWith('~') ? 0 : 1;
        const bTeam = b.type === 'global' || !b.key.startsWith('~') ? 0 : 1;
        return aTeam - bTeam || a.name.localeCompare(b.name);
      });
  } catch {
    return [];
  }
}

export async function getDefaultSpace({ preferredSpaceId = '', asApp = false } = {}) {
  const client = asApp ? api.asApp() : api.asUser();

  if (preferredSpaceId) {
    const pinnedRes = await client.requestConfluence(
      route`/wiki/api/v2/spaces/${String(preferredSpaceId)}`,
      { headers: { Accept: 'application/json' } }
    );
    if (!pinnedRes.ok) {
      throw new Error(
        `Pinned Confluence space (${preferredSpaceId}) is not accessible (${pinnedRes.status}). Select another space in Customize.`
      );
    }
    return pinnedRes.json();
  }

  const response = await client.requestConfluence(route`/wiki/api/v2/spaces?limit=25`, {
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Confluence space lookup failed (${response.status}): ${body}`);
  }

  const data = await response.json();
  const spaces = Array.isArray(data?.results) ? data.results : [];
  if (spaces.length === 0) {
    throw new Error('No accessible Confluence spaces found.');
  }

  // Prefer global/team spaces over personal (~) spaces
  const teamSpace = spaces.find((s) => s?.type === 'global' || !String(s?.key || '').startsWith('~'));
  return teamSpace || spaces[0];
}

export async function createConfluencePage({ title, htmlBody, spaceId, asApp = false }) {
  const client = asApp ? api.asApp() : api.asUser();
  const targetSpaceId = spaceId || (await getDefaultSpace({ asApp })).id;

  const response = await client.requestConfluence(route`/wiki/api/v2/pages`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      spaceId: String(targetSpaceId),
      status: 'current',
      title: String(title).slice(0, 255),
      body: {
        representation: 'storage',
        value: String(htmlBody || '<p></p>'),
      },
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Confluence page creation failed (${response.status}): ${body}`);
  }

  const data = await response.json();
  const baseUrl = data?._links?.base || '';
  const url = buildPageUrl(baseUrl, data?._links?.webui);

  return {
    id: String(data?.id || ''),
    title: data?.title || title,
    spaceId: String(data?.spaceId || targetSpaceId),
    url,
  };
}
