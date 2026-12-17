import Resolver from '@forge/resolver';
import { calculateBossStatus, calculateLeaderboard } from '../shared/bossMath.js';
import {
  buildQuestVerifiedCommentAdf,
  buildVerdictCommentAdf,
} from '../shared/commentFormatter.js';
import {
  DEFAULT_QUEST_STEPS,
  QUEST_STATUS,
  VERDICTS,
  mergeProjectSettings,
  normalizeVerdict,
} from '../shared/constants.js';
import {
  buildDraftSpecHtml,
  buildReleaseReportHtml,
  createConfluencePage,
  getDefaultSpace,
  listSpaces,
  searchSpecs,
} from './services/confluenceService.js';
import {
  fetchIssue,
  fetchOpenProjectIssues,
  getCurrentUser,
  isBugIssue,
  postIssueComment,
  transitionIssueToDone,
  verifyProjectAccess,
} from './services/jiraService.js';
import { extractKeywords, runQuickSpecJudge } from './services/quickJudge.js';
import {
  appendBattleLog,
  deleteProjectSettings,
  extractProjectKey,
  getBattleLog,
  getPatchCycle,
  getProjectSettings,
  getQuest,
  getVerdict,
  listProjectQuests,
  listProjectVerdicts,
  resetPatchCycle,
  saveProjectSettings,
  saveQuest,
  saveVerdict,
} from './services/storageService.js';

const resolver = new Resolver();

function resolveProjectKey(req) {
  const key = req?.context?.extension?.project?.key || req?.payload?.projectKey || '';
  if (!key) {
    throw new Error('Could not resolve Jira project key.');
  }
  return String(key).trim().toUpperCase();
}

async function assertIssueInProject(issueKey, projectKey) {
  const issue = await fetchIssue(issueKey);
  if (issue.projectKey && issue.projectKey.toUpperCase() !== projectKey.toUpperCase()) {
    throw new Error(`Issue ${issueKey} does not belong to project ${projectKey}.`);
  }
  return issue;
}

async function computeRadarState(req) {
  const projectKey = resolveProjectKey(req);

  const [verdicts, quests, openIssues, cycle, rawSettings, battleLog, spaces] = await Promise.all([
    listProjectVerdicts(projectKey),
    listProjectQuests(projectKey),
    fetchOpenProjectIssues(projectKey),
    getPatchCycle(projectKey),
    getProjectSettings(projectKey),
    getBattleLog(projectKey),
    listSpaces(),
  ]);

  const settings = mergeProjectSettings(rawSettings);
  const boss = calculateBossStatus({
    verdicts,
    quests,
    openIssues,
    cycleStartedAt: cycle?.startedAt || null,
    settings,
  });
  const leaderboard = calculateLeaderboard({
    verdicts,
    quests,
    battleLog,
    cycleStartedAt: cycle?.startedAt || null,
    settings,
  });

  return {
    projectKey,
    projectName: req?.context?.extension?.project?.name || projectKey,
    refreshedAt: new Date().toISOString(),
    settings,
    spaces,
    battleLog,
    leaderboard,
    ...boss,
  };
}

async function runSingleRadarTriage({
  issueKey,
  projectKey,
  settings,
  postComment = false,
  actor = '',
}) {
  const [issue, user] = await Promise.all([
    fetchIssue(issueKey),
    actor ? Promise.resolve({ displayName: actor }) : getCurrentUser(),
  ]);
  const keywords = extractKeywords(`${issue.summary} ${issue.plainDescription}`, 5);
  const query = keywords.join(' ') || issue.summary;
  const specResult = await searchSpecs({
    query,
    spaceKey: settings?.confluenceSpaceKey || '',
    spaceId: settings?.confluenceSpaceId || '',
    limit: 5,
  });
  const judgment = runQuickSpecJudge(issue, specResult);
  if (judgment.searchError) {
    throw new Error(judgment.warning || 'Confluence spec search unavailable.');
  }

  let commentInfo = null;
  if (postComment) {
    const adf = buildVerdictCommentAdf({
      issueKey,
      verdict: judgment.verdict,
      rationale: judgment.rationale,
      citations: judgment.citations,
      judgeTone: true,
      settings,
    });
    commentInfo = await postIssueComment(issueKey, adf);
  }

  const savedVerdict = await saveVerdict({
    issueKey,
    projectKey: issue.projectKey || projectKey,
    issueSummary: issue.summary,
    verdict: judgment.verdict,
    rationale: judgment.rationale,
    citations: judgment.citations,
    judgeTone: true,
    source: 'radar-triage',
    ...(commentInfo
      ? {
          lastCommentId: commentInfo.id,
          lastCommentedAt: commentInfo.created || new Date().toISOString(),
        }
      : {}),
  });

  await appendBattleLog(projectKey, {
    type: 'VERDICT',
    actor: user.displayName,
    issueKey,
    summary: issue.summary,
    detail: `Bug Court ruled ${judgment.verdict} (${judgment.citations.length} spec match${judgment.citations.length === 1 ? '' : 'es'})`,
  }).catch(() => {});

  return { issue, verdict: savedVerdict };
}

resolver.define('getBossRadar', async (req) => computeRadarState(req));

resolver.define('resetPatchCycle', async (req) => {
  const projectKey = resolveProjectKey(req);
  await verifyProjectAccess(projectKey);
  await resetPatchCycle(projectKey);
  await appendBattleLog(projectKey, {
    type: 'CYCLE_RESET',
    issueKey: projectKey,
    summary: 'New patch cycle started',
    detail: 'Boss HP baseline and combat damage counters reset.',
  }).catch(() => {});
  return computeRadarState(req);
});

resolver.define('saveProjectSettings', async (req) => {
  const projectKey = resolveProjectKey(req);
  await verifyProjectAccess(projectKey);
  const normalized = mergeProjectSettings(req?.payload?.settings);
  await saveProjectSettings(projectKey, normalized);
  return computeRadarState(req);
});

resolver.define('resetProjectSettings', async (req) => {
  const projectKey = resolveProjectKey(req);
  await verifyProjectAccess(projectKey);
  await deleteProjectSettings(projectKey);
  return computeRadarState(req);
});

resolver.define('triageIssueFromRadar', async (req) => {
  const projectKey = resolveProjectKey(req);
  const issueKey = req?.payload?.issueKey;
  if (!issueKey) {
    throw new Error('issueKey is required.');
  }
  const settings = mergeProjectSettings(await getProjectSettings(projectKey));
  await runSingleRadarTriage({
    issueKey,
    projectKey,
    settings,
    postComment: Boolean(req?.payload?.postComment),
  });
  return computeRadarState(req);
});

resolver.define('triageAllUntriaged', async (req) => {
  const projectKey = resolveProjectKey(req);
  const [openIssues, verdicts, rawSettings, user] = await Promise.all([
    fetchOpenProjectIssues(projectKey),
    listProjectVerdicts(projectKey),
    getProjectSettings(projectKey),
    getCurrentUser(),
  ]);
  const settings = mergeProjectSettings(rawSettings);
  const judgedKeys = new Set(verdicts.map((v) => v?.issueKey).filter(Boolean));
  const untriaged = openIssues.filter((i) => isBugIssue(i) && !judgedKeys.has(i.key));

  for (const issue of untriaged.slice(0, 10)) {
    await runSingleRadarTriage({
      issueKey: issue.key,
      projectKey,
      settings,
      postComment: false,
      actor: user.displayName,
    });
  }

  return computeRadarState(req);
});

resolver.define('createQuestFromRadar', async (req) => {
  const projectKey = resolveProjectKey(req);
  const issueKey = req?.payload?.issueKey;
  if (!issueKey) {
    throw new Error('issueKey is required.');
  }

  const [issue, verdictRecord, user] = await Promise.all([
    fetchIssue(issueKey),
    getVerdict(issueKey),
    getCurrentUser(),
  ]);
  const verdict =
    verdictRecord?.verdict || normalizeVerdict(req?.payload?.verdict) || VERDICTS.REAL_BUG;
  if (verdict === VERDICTS.WORKING_AS_INTENDED) {
    throw new Error('Working as Intended issues do not require a QA Quest.');
  }

  const stepTexts = DEFAULT_QUEST_STEPS[verdict] || DEFAULT_QUEST_STEPS[VERDICTS.REAL_BUG];
  await saveQuest({
    issueKey,
    projectKey: issue.projectKey || extractProjectKey(issueKey) || projectKey,
    issueSummary: issue.summary,
    verdict,
    status: QUEST_STATUS.OPEN,
    steps: stepTexts.map((text, idx) => ({
      id: `step-${Date.now()}-${idx + 1}`,
      text,
      done: false,
    })),
    createdAt: new Date().toISOString(),
  });

  await appendBattleLog(projectKey, {
    type: 'QUEST_CREATED',
    actor: user.displayName,
    issueKey,
    summary: issue.summary,
    detail: `QA Quest initialized (${stepTexts.length} steps)`,
  }).catch(() => {});

  return computeRadarState(req);
});

resolver.define('toggleQuestStepFromRadar', async (req) => {
  const projectKey = resolveProjectKey(req);
  const issueKey = req?.payload?.issueKey;
  const stepId = req?.payload?.stepId;
  const done = Boolean(req?.payload?.done);
  if (!issueKey || !stepId) {
    throw new Error('issueKey and stepId are required.');
  }

  const [, quest] = await Promise.all([
    assertIssueInProject(issueKey, projectKey),
    getQuest(issueKey),
  ]);
  if (!quest) {
    throw new Error('QA Quest card not found.');
  }

  const steps = (quest.steps || []).map((step) =>
    step.id === stepId ? { ...step, done } : step
  );

  await saveQuest({
    ...quest,
    status: done ? quest.status : QUEST_STATUS.OPEN,
    steps,
  });

  return computeRadarState(req);
});

resolver.define('addQuestStepFromRadar', async (req) => {
  const projectKey = resolveProjectKey(req);
  const issueKey = req?.payload?.issueKey;
  const text = String(req?.payload?.text || '').trim().slice(0, 240);
  if (!issueKey || !text) {
    throw new Error('issueKey and step text are required.');
  }

  const [, quest] = await Promise.all([
    assertIssueInProject(issueKey, projectKey),
    getQuest(issueKey),
  ]);
  if (!quest) {
    throw new Error('QA Quest card not found.');
  }

  const existingSteps = Array.isArray(quest.steps) ? quest.steps : [];
  if (existingSteps.length >= 25) {
    throw new Error('Maximum 25 verification steps per QA Quest.');
  }

  await saveQuest({
    ...quest,
    status: QUEST_STATUS.OPEN,
    steps: [
      ...existingSteps,
      { id: `step-${Date.now()}`, text, done: false },
    ],
  });

  return computeRadarState(req);
});

resolver.define('completeQuestFromRadar', async (req) => {
  const projectKey = resolveProjectKey(req);
  const issueKey = req?.payload?.issueKey;
  if (!issueKey) {
    throw new Error('issueKey is required.');
  }

  const [, quest, user, rawSettings] = await Promise.all([
    assertIssueInProject(issueKey, projectKey),
    getQuest(issueKey),
    getCurrentUser(),
    getProjectSettings(projectKey),
  ]);
  if (!quest) {
    throw new Error('QA Quest card not found.');
  }

  const steps = Array.isArray(quest.steps) ? quest.steps : [];
  if (steps.length === 0 || !steps.every((s) => s.done)) {
    throw new Error('Complete all verification steps before marking this quest verified.');
  }

  const verifiedAt = new Date().toISOString();
  const adf = buildQuestVerifiedCommentAdf({
    issueKey,
    verdict: quest.verdict,
    steps,
    verifiedBy: user.displayName,
    verifiedAt,
  });

  const commentInfo = await postIssueComment(issueKey, adf);
  await saveQuest({
    ...quest,
    status: QUEST_STATUS.VERIFIED,
    verifiedBy: user.displayName,
    verifiedAt,
    verifiedCommentId: commentInfo.id,
  });

  const settings = mergeProjectSettings(rawSettings);
  await appendBattleLog(projectKey, {
    type: 'QUEST_VERIFIED',
    actor: user.displayName,
    issueKey,
    summary: quest.issueSummary || issueKey,
    detail: `Quest verified by ${user.displayName} (-${settings.hpWeights.quest} HP)`,
  }).catch(() => {});

  return computeRadarState(req);
});

resolver.define('draftSpecFromRadar', async (req) => {
  const projectKey = resolveProjectKey(req);
  const issueKey = req?.payload?.issueKey;
  if (!issueKey) {
    throw new Error('issueKey is required.');
  }

  const [issue, existingVerdict, rawSettings, user] = await Promise.all([
    assertIssueInProject(issueKey, projectKey),
    getVerdict(issueKey),
    getProjectSettings(projectKey),
    getCurrentUser(),
  ]);

  if (existingVerdict?.verdict !== VERDICTS.DESIGN_GAP) {
    throw new Error('Draft Confluence specs are only created for DESIGN_GAP rulings.');
  }

  const existingDraft = (Array.isArray(existingVerdict.citations) ? existingVerdict.citations : []).find(
    (c) => String(c?.title || '').startsWith(`[Spec Draft] ${issueKey}:`) && c?.url
  );
  if (existingDraft) {
    return {
      radar: await computeRadarState(req),
      page: { title: existingDraft.title, url: existingDraft.url },
    };
  }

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

  await saveVerdict({
    ...(existingVerdict || {}),
    issueKey,
    projectKey: issue.projectKey || extractProjectKey(issueKey) || projectKey,
    issueSummary: issue.summary,
    verdict: existingVerdict?.verdict || VERDICTS.DESIGN_GAP,
    rationale:
      existingVerdict?.rationale ||
      `Created draft Confluence spec "${page.title}" to resolve the specification gap.`,
    citations: mergedCitations,
    judgeTone: existingVerdict?.judgeTone ?? true,
    source: existingVerdict?.source || 'radar-spec-draft',
  });

  await appendBattleLog(projectKey, {
    type: 'SPEC_DRAFT',
    actor: user.displayName,
    issueKey,
    summary: page.title,
    detail: `Drafted Confluence spec in ${space.name || space.key || 'Confluence'}`,
  }).catch(() => {});

  return {
    radar: await computeRadarState(req),
    page,
  };
});

resolver.define('postVerdictCommentFromRadar', async (req) => {
  const projectKey = resolveProjectKey(req);
  const issueKey = req?.payload?.issueKey;
  if (!issueKey) {
    throw new Error('issueKey is required.');
  }

  const [issue, existing, rawSettings] = await Promise.all([
    fetchIssue(issueKey),
    getVerdict(issueKey),
    getProjectSettings(projectKey),
  ]);
  if (!existing) {
    throw new Error('Run a Bug Court check before posting a Jira comment.');
  }

  const settings = mergeProjectSettings(rawSettings);
  const judgeTone =
    req?.payload?.judgeTone !== undefined ? Boolean(req.payload.judgeTone) : Boolean(existing.judgeTone ?? true);

  const adf = buildVerdictCommentAdf({
    issueKey,
    verdict: existing.verdict,
    rationale: existing.rationale,
    citations: existing.citations || [],
    judgeTone,
    settings,
  });
  const commentInfo = await postIssueComment(issueKey, adf);

  await saveVerdict({
    ...existing,
    projectKey: issue.projectKey || existing.projectKey || projectKey,
    issueSummary: issue.summary || existing.issueSummary,
    judgeTone,
    lastCommentId: commentInfo.id,
    lastCommentedAt: commentInfo.created || new Date().toISOString(),
  });

  return computeRadarState(req);
});

resolver.define('resolveIssueFromRadar', async (req) => {
  const projectKey = resolveProjectKey(req);
  const issueKey = req?.payload?.issueKey;
  if (!issueKey) {
    throw new Error('issueKey is required.');
  }

  const [, existingVerdict, quest, rawSettings, user] = await Promise.all([
    assertIssueInProject(issueKey, projectKey),
    getVerdict(issueKey),
    getQuest(issueKey),
    getProjectSettings(projectKey),
    getCurrentUser(),
  ]);

  if (quest && quest.status !== QUEST_STATUS.VERIFIED) {
    throw new Error('Complete the open QA Quest before marking this issue Done.');
  }

  const settings = mergeProjectSettings(rawSettings);
  const transition = await transitionIssueToDone(issueKey);
  const resolvedAt = new Date().toISOString();

  let damage = 0;
  if (existingVerdict?.verdict === VERDICTS.REAL_BUG) {
    damage = settings.hpWeights.realBug;
  } else if (existingVerdict?.verdict === VERDICTS.DESIGN_GAP) {
    damage = settings.hpWeights.designGap;
  }

  if (existingVerdict) {
    await saveVerdict({
      ...existingVerdict,
      resolvedAt,
      resolvedBy: user.displayName,
      resolvedDamage: damage,
    });
  }

  await appendBattleLog(projectKey, {
    type: 'ISSUE_RESOLVED',
    actor: user.displayName,
    damage,
    issueKey,
    summary: existingVerdict?.issueSummary || issueKey,
    detail:
      damage > 0
        ? `Moved ${issueKey} to ${transition.statusName} by ${user.displayName} (-${damage} HP)`
        : `Moved ${issueKey} to ${transition.statusName} by ${user.displayName}`,
  }).catch(() => {});

  return computeRadarState(req);
});

resolver.define('publishReleaseReport', async (req) => {
  const [radar, user] = await Promise.all([computeRadarState(req), getCurrentUser()]);
  const publishedAt = new Date().toISOString();
  const space = await getDefaultSpace({
    preferredSpaceId: radar.settings?.confluenceSpaceId || '',
  });

  const statusTag = radar.hpPercent === 0 ? 'Ship Ready' : `${radar.bossPhase} (${radar.hpPercent}% HP)`;
  const dateStamp = publishedAt.slice(0, 16).replace('T', ' ');
  const title = `[PatchQuest Release Report] ${radar.projectKey} — ${statusTag} (${dateStamp} UTC)`;

  const htmlBody = buildReleaseReportHtml({
    projectKey: radar.projectKey,
    hpPercent: radar.hpPercent,
    shipReady: radar.shipReady,
    bossPhase: radar.bossPhase,
    bossProfile: radar.bossProfile,
    counts: radar.counts,
    debuffs: radar.debuffs,
    threats: radar.threats,
    publishedAt,
    settings: radar.settings,
  });

  const page = await createConfluencePage({
    title,
    htmlBody,
    spaceId: space.id,
  });

  await appendBattleLog(radar.projectKey, {
    type: 'REPORT_PUBLISHED',
    actor: user.displayName,
    issueKey: radar.projectKey,
    summary: page.title,
    detail: `Published release readiness report to ${space.name || space.key || 'Confluence'}`,
  }).catch(() => {});

  return {
    page,
    publishedAt,
    radar: await computeRadarState(req),
  };
});

export const handler = resolver.getDefinitions();
