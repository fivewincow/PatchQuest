import {
  DEFAULT_QUEST_STEPS,
  QUEST_STATUS,
  VERDICTS,
  mergeProjectSettings,
  normalizeVerdict,
} from '../shared/constants.js';
import { calculateBossStatus } from '../shared/bossMath.js';
import { buildVerdictCommentAdf } from '../shared/commentFormatter.js';
import {
  buildDraftSpecHtml,
  createConfluencePage,
  getDefaultSpace,
  listSpaces,
  searchSpecs,
} from './services/confluenceService.js';
import { fetchIssue, fetchOpenProjectIssues, postIssueComment } from './services/jiraService.js';
import {
  appendBattleLog,
  extractProjectKey,
  getPatchCycle,
  getProjectSettings,
  getQuest,
  getVerdict,
  listProjectQuests,
  listProjectVerdicts,
  saveQuest,
  saveVerdict,
} from './services/storageService.js';

function resolveIssueKey(payload) {
  return payload?.issueKey || payload?.context?.jira?.issueKey || '';
}

function safeParseJsonArray(rawValue) {
  if (!rawValue) return [];
  if (Array.isArray(rawValue)) return rawValue;
  try {
    const parsed = JSON.parse(String(rawValue));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function getIssueContext(payload) {
  const issueKey = resolveIssueKey(payload);
  if (!issueKey) {
    return { ok: false, error: 'issueKey is required.' };
  }

  try {
    const [issue, existingVerdict, existingQuest] = await Promise.all([
      fetchIssue(issueKey),
      getVerdict(issueKey),
      getQuest(issueKey),
    ]);

    return {
      ok: true,
      issue,
      existingVerdict: existingVerdict || null,
      existingQuest: existingQuest || null,
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'Failed to load Jira issue context.' };
  }
}

export async function searchConfluenceSpecs(payload) {
  const query = payload?.query || '';
  let spaceKey = payload?.spaceKey || '';
  let spaceId = payload?.spaceId || '';
  if (!query.trim()) {
    return { ok: false, items: [], error: 'query is required.' };
  }

  const projectKey =
    payload?.projectKey ||
    payload?.context?.jira?.projectKey ||
    extractProjectKey(resolveIssueKey(payload));

  if ((!spaceKey || !spaceId) && projectKey && projectKey !== 'UNKNOWN') {
    const settings = await getProjectSettings(projectKey);
    if (!spaceKey) spaceKey = settings?.confluenceSpaceKey || '';
    if (!spaceId) spaceId = settings?.confluenceSpaceId || '';
  }

  if (spaceKey && !spaceId) {
    const spaces = await listSpaces();
    const match = spaces.find(
      (s) => String(s.key || '').toUpperCase() === String(spaceKey).toUpperCase()
    );
    if (match) spaceId = match.id;
  }

  const result = await searchSpecs({ query, spaceKey, spaceId, limit: 5 });
  return {
    ok: true,
    items: result.items,
    warning: result.warning,
  };
}

export async function recordCourtVerdict(payload) {
  const issueKey = resolveIssueKey(payload);
  const verdict = normalizeVerdict(payload?.verdict);
  const rationale = String(payload?.rationale || '').trim();
  const judgeTone = payload?.judgeTone !== undefined ? Boolean(payload.judgeTone) : true;

  let parsedCitations = [];
  if (payload?.citationsJson !== undefined && payload?.citationsJson !== null && String(payload.citationsJson).trim() !== '') {
    if (Array.isArray(payload.citationsJson)) {
      parsedCitations = payload.citationsJson;
    } else {
      try {
        const parsed = JSON.parse(String(payload.citationsJson));
        if (!Array.isArray(parsed)) {
          return { ok: false, error: 'citationsJson must be a JSON array.' };
        }
        parsedCitations = parsed;
      } catch {
        return { ok: false, error: 'citationsJson must be valid JSON array.' };
      }
    }
  }

  const citations = parsedCitations.slice(0, 10).map((c) => ({
    title: String(c?.title || 'Confluence Spec').slice(0, 200),
    url: String(c?.url || '').slice(0, 500),
    excerpt: String(c?.excerpt || '').slice(0, 300),
  }));

  if (!issueKey) {
    return { ok: false, error: 'issueKey is required.' };
  }
  if (!verdict) {
    return {
      ok: false,
      error: 'verdict must be one of REAL_BUG, WORKING_AS_INTENDED, DESIGN_GAP.',
    };
  }

  try {
    let issueSummary = issueKey;
    let projectKey = extractProjectKey(issueKey);
    const issue = await fetchIssue(issueKey);
    issueSummary = issue.summary || issueKey;
    projectKey = issue.projectKey || projectKey;

    const settings = await getProjectSettings(projectKey);
    const adf = buildVerdictCommentAdf({
      issueKey,
      verdict,
      rationale,
      citations,
      judgeTone,
      settings,
    });
    const commentResult = await postIssueComment(issueKey, adf);

    const savedVerdict = await saveVerdict({
      issueKey,
      projectKey,
      issueSummary,
      verdict,
      rationale,
      citations,
      judgeTone,
      source: 'rovo-agent',
      lastCommentId: commentResult.id,
      lastCommentedAt: commentResult.created || new Date().toISOString(),
    });

    await appendBattleLog(projectKey, {
      type: 'VERDICT',
      actor: 'Rovo Agent',
      issueKey,
      summary: issueSummary,
      detail: `Rovo Agent ruled ${savedVerdict.verdict} (${citations.length} spec match${citations.length === 1 ? '' : 'es'})`,
    }).catch(() => {});

    return {
      ok: true,
      verdict: savedVerdict,
      commentPosted: true,
      commentId: commentResult.id,
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'Failed to record Bug Court verdict.' };
  }
}

export async function createQaQuest(payload) {
  const issueKey = resolveIssueKey(payload);
  if (!issueKey) {
    return { ok: false, error: 'issueKey is required.' };
  }

  try {
    const existingVerdict = await getVerdict(issueKey);
    const verdict = existingVerdict?.verdict || VERDICTS.REAL_BUG;

    if (verdict === VERDICTS.WORKING_AS_INTENDED) {
      return {
        ok: false,
        error: 'WORKING_AS_INTENDED issues do not require a QA Quest.',
      };
    }

    const rawSteps = safeParseJsonArray(payload?.stepsJson)
      .map((s) => (typeof s === 'string' ? s.trim() : String(s?.text || '').trim()))
      .filter(Boolean)
      .slice(0, 25);

    const stepTexts =
      rawSteps.length > 0
        ? rawSteps
        : DEFAULT_QUEST_STEPS[verdict] || DEFAULT_QUEST_STEPS[VERDICTS.REAL_BUG];

    const issue = await fetchIssue(issueKey);
    const issueSummary = issue.summary || existingVerdict?.issueSummary || issueKey;
    const projectKey = issue.projectKey || existingVerdict?.projectKey || extractProjectKey(issueKey);

    const steps = stepTexts.map((text, index) => ({
      id: `step-${Date.now()}-${index + 1}`,
      text,
      done: false,
    }));

    const quest = await saveQuest({
      issueKey,
      projectKey,
      issueSummary,
      verdict,
      status: QUEST_STATUS.OPEN,
      steps,
      createdAt: new Date().toISOString(),
    });

    await appendBattleLog(projectKey, {
      type: 'QUEST_CREATED',
      actor: 'Rovo Agent',
      issueKey,
      summary: issueSummary,
      detail: `Rovo Agent created QA Quest (${steps.length} steps)`,
    }).catch(() => {});

    return {
      ok: true,
      quest,
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'Failed to create QA Quest.' };
  }
}

export async function getBossRadarAction(payload) {
  const projectKey = String(
    payload?.projectKey ||
      payload?.context?.jira?.projectKey ||
      extractProjectKey(payload?.context?.jira?.issueKey || '')
  )
    .trim()
    .toUpperCase();

  if (!projectKey || projectKey === 'UNKNOWN') {
    return { ok: false, error: 'projectKey is required (e.g. PD).' };
  }

  try {
    const [verdicts, quests, openIssues, cycle, settings] = await Promise.all([
      listProjectVerdicts(projectKey),
      listProjectQuests(projectKey),
      fetchOpenProjectIssues(projectKey),
      getPatchCycle(projectKey),
      getProjectSettings(projectKey),
    ]);

    const boss = calculateBossStatus({
      verdicts,
      quests,
      openIssues,
      cycleStartedAt: cycle?.startedAt || null,
      settings,
    });

    return {
      ok: true,
      projectKey,
      shipGate: boss.shipGate || (boss.shipReady ? 'READY' : 'BLOCKED'),
      hpPercent: boss.hpPercent,
      currentHp: boss.currentHp,
      maxHp: boss.maxHp,
      bossPhase: boss.bossPhase,
      bossName: boss.bossProfile?.name,
      taunt: boss.bossProfile?.taunt,
      statusBanner: boss.statusBanner,
      counts: boss.counts,
      debuffs: boss.debuffs,
      topThreats: boss.threats.slice(0, 10),
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'Failed to fetch Patch Boss Radar.' };
  }
}

export async function createDraftSpecAction(payload) {
  const issueKey = resolveIssueKey(payload);
  if (!issueKey) {
    return { ok: false, error: 'issueKey is required.' };
  }

  try {
    const projectKeyFallback = extractProjectKey(issueKey);
    const [issue, existingVerdict, rawSettings] = await Promise.all([
      fetchIssue(issueKey),
      getVerdict(issueKey),
      getProjectSettings(projectKeyFallback),
    ]);

    if (existingVerdict && existingVerdict.verdict !== VERDICTS.DESIGN_GAP) {
      return {
        ok: false,
        error: `create-draft-spec is only valid for DESIGN_GAP issues (current verdict: ${existingVerdict.verdict}).`,
      };
    }

    const existingDraft = (Array.isArray(existingVerdict?.citations) ? existingVerdict.citations : []).find(
      (c) => String(c?.title || '').startsWith(`[Spec Draft] ${issueKey}:`) && c?.url
    );
    if (existingDraft) {
      return {
        ok: true,
        page: { title: existingDraft.title, url: existingDraft.url },
        verdict: existingVerdict,
      };
    }

    const projectKey = issue.projectKey || projectKeyFallback;
    const settings = mergeProjectSettings(rawSettings);
    const space = await getDefaultSpace({
      preferredSpaceId: settings.confluenceSpaceId || '',
    });

    const title = `[Spec Draft] ${issueKey}: ${issue.summary}`;
    const htmlBody = buildDraftSpecHtml({
      issueKey,
      summary: issue.summary,
      description: issue.plainDescription,
      rationale: existingVerdict?.rationale,
    });

    const page = await createConfluencePage({
      title,
      htmlBody,
      spaceId: space.id,
    });

    const newCitation = {
      title: page.title,
      url: page.url,
      excerpt: `Drafted Confluence spec for ${issueKey} (${space.name || space.key || 'Confluence'}).`,
    };
    const prevCitations = Array.isArray(existingVerdict?.citations) ? existingVerdict.citations : [];
    const mergedCitations = [
      newCitation,
      ...prevCitations.filter((c) => c?.url !== newCitation.url && c?.title !== newCitation.title),
    ];

    const savedVerdict = await saveVerdict({
      ...(existingVerdict || {}),
      issueKey,
      projectKey,
      issueSummary: issue.summary,
      verdict: existingVerdict?.verdict || VERDICTS.DESIGN_GAP,
      rationale:
        existingVerdict?.rationale ||
        `Created draft Confluence spec "${page.title}" to resolve the specification gap.`,
      citations: mergedCitations,
      judgeTone: existingVerdict?.judgeTone ?? true,
      source: existingVerdict?.source || 'rovo-spec-draft',
    });

    await appendBattleLog(projectKey, {
      type: 'SPEC_DRAFT',
      actor: 'Rovo Agent',
      issueKey,
      summary: page.title,
      detail: `Rovo Agent drafted Confluence spec in ${space.name || space.key || 'Confluence'}`,
    }).catch(() => {});

    return {
      ok: true,
      page,
      verdict: savedVerdict,
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'Failed to create Confluence draft spec.' };
  }
}
