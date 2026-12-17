import Resolver from '@forge/resolver';
import {
  DEFAULT_QUEST_STEPS,
  QUEST_STATUS,
  VERDICTS,
  normalizeVerdict,
} from '../shared/constants.js';
import {
  buildQuestVerifiedCommentAdf,
  buildVerdictCommentAdf,
} from '../shared/commentFormatter.js';
import {
  buildDraftSpecHtml,
  createConfluencePage,
  getDefaultSpace,
  searchSpecs,
} from './services/confluenceService.js';
import { fetchIssue, getCurrentUser, postIssueComment } from './services/jiraService.js';
import { extractKeywords, runQuickSpecJudge } from './services/quickJudge.js';
import {
  appendBattleLog,
  extractProjectKey,
  getProjectSettings,
  getQuest,
  getVerdict,
  saveQuest,
  saveVerdict,
} from './services/storageService.js';

const resolver = new Resolver();

function getIssueKeyFromReq(req) {
  return req?.context?.extension?.issue?.key || req?.payload?.issueKey || '';
}

async function loadPanelState(issueKey) {
  const [issue, verdict, quest] = await Promise.all([
    fetchIssue(issueKey),
    getVerdict(issueKey),
    getQuest(issueKey),
  ]);

  return {
    issue,
    verdict: verdict || null,
    quest: quest || null,
  };
}

resolver.define('getPanelState', async (req) => {
  const issueKey = getIssueKeyFromReq(req);
  if (!issueKey) {
    throw new Error('Could not resolve Jira issue key.');
  }
  return loadPanelState(issueKey);
});

resolver.define('runQuickBugCourt', async (req) => {
  const issueKey = getIssueKeyFromReq(req);
  const judgeTone = req?.payload?.judgeTone !== undefined ? Boolean(req.payload.judgeTone) : true;
  const postComment = Boolean(req?.payload?.postComment);

  const [issue, user] = await Promise.all([
    fetchIssue(issueKey),
    getCurrentUser().catch(() => ({ displayName: 'QA Reviewer' })),
  ]);
  const projectKey = issue.projectKey || extractProjectKey(issueKey);
  const settings = await getProjectSettings(projectKey);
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
      judgeTone,
      settings,
    });
    commentInfo = await postIssueComment(issueKey, adf);
  }

  const savedVerdict = await saveVerdict({
    issueKey,
    projectKey,
    issueSummary: issue.summary,
    verdict: judgment.verdict,
    rationale: judgment.rationale,
    citations: judgment.citations,
    judgeTone,
    source: judgment.source,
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
    detail: `Bug Court ruled ${savedVerdict.verdict} (${judgment.citations.length} spec match${judgment.citations.length === 1 ? '' : 'es'})`,
  }).catch(() => {});

  const quest = await getQuest(issueKey);

  return {
    issue,
    verdict: savedVerdict,
    quest: quest || null,
    warning: specResult.warning || null,
    commentPosted: Boolean(commentInfo),
  };
});

resolver.define('saveVerdict', async (req) => {
  const issueKey = getIssueKeyFromReq(req);
  const verdict = normalizeVerdict(req?.payload?.verdict);
  if (!verdict) {
    throw new Error('Invalid verdict value.');
  }

  const [issue, existing, user] = await Promise.all([
    fetchIssue(issueKey),
    getVerdict(issueKey),
    getCurrentUser().catch(() => ({ displayName: 'QA Reviewer' })),
  ]);
  const rationale =
    req?.payload?.rationale !== undefined
      ? String(req.payload.rationale).trim()
      : existing?.rationale || '';
  const judgeTone =
    req?.payload?.judgeTone !== undefined
      ? Boolean(req.payload.judgeTone)
      : existing?.judgeTone ?? true;
  const citations = Array.isArray(existing?.citations) ? existing.citations : [];

  let commentInfo = null;
  if (req?.payload?.postComment) {
    const projectKey = issue.projectKey || extractProjectKey(issueKey);
    const settings = await getProjectSettings(projectKey);
    const adf = buildVerdictCommentAdf({
      issueKey,
      verdict,
      rationale,
      citations,
      judgeTone,
      settings,
    });
    commentInfo = await postIssueComment(issueKey, adf);
  }

  const projectKey = issue.projectKey || extractProjectKey(issueKey);
  const savedVerdict = await saveVerdict({
    ...(existing || {}),
    issueKey,
    projectKey,
    issueSummary: issue.summary,
    verdict,
    rationale,
    citations,
    judgeTone,
    autoJudged: false,
    source: 'panel-manual',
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
    detail: `Manual Bug Court ruling set to ${savedVerdict.verdict}`,
  }).catch(() => {});

  return {
    verdict: savedVerdict,
    commentPosted: Boolean(commentInfo),
  };
});

resolver.define('postVerdictComment', async (req) => {
  const issueKey = getIssueKeyFromReq(req);
  const [issue, existing, user] = await Promise.all([
    fetchIssue(issueKey),
    getVerdict(issueKey),
    getCurrentUser().catch(() => ({ displayName: 'QA Reviewer' })),
  ]);

  if (!existing) {
    throw new Error('Please run or save a Bug Court verdict first.');
  }

  const judgeTone =
    req?.payload?.judgeTone !== undefined ? Boolean(req.payload.judgeTone) : Boolean(existing.judgeTone);

  const projectKey = issue.projectKey || existing.projectKey || extractProjectKey(issueKey);
  const settings = await getProjectSettings(projectKey);
  const adf = buildVerdictCommentAdf({
    issueKey,
    verdict: existing.verdict,
    rationale: existing.rationale,
    citations: existing.citations || [],
    judgeTone,
    settings,
  });

  const commentInfo = await postIssueComment(issueKey, adf);
  const savedVerdict = await saveVerdict({
    ...existing,
    projectKey,
    issueSummary: issue.summary || existing.issueSummary,
    judgeTone,
    lastCommentId: commentInfo.id,
    lastCommentedAt: commentInfo.created || new Date().toISOString(),
  });

  return {
    verdict: savedVerdict,
    commentId: commentInfo.id,
  };
});

resolver.define('createQuest', async (req) => {
  const issueKey = getIssueKeyFromReq(req);
  const [issue, verdictRecord, user] = await Promise.all([
    fetchIssue(issueKey),
    getVerdict(issueKey),
    getCurrentUser().catch(() => ({ displayName: 'QA Reviewer' })),
  ]);

  const verdict = verdictRecord?.verdict || normalizeVerdict(req?.payload?.verdict) || VERDICTS.REAL_BUG;
  if (verdict === VERDICTS.WORKING_AS_INTENDED) {
    throw new Error('Working as Intended issues do not require a QA Quest.');
  }

  const customSteps = Array.isArray(req?.payload?.steps)
    ? req.payload.steps.map((s) => String(s || '').trim()).filter(Boolean)
    : [];

  const stepTexts =
    customSteps.length > 0
      ? customSteps
      : DEFAULT_QUEST_STEPS[verdict] || DEFAULT_QUEST_STEPS[VERDICTS.REAL_BUG];

  const projectKey = issue.projectKey || extractProjectKey(issueKey);
  const quest = await saveQuest({
    issueKey,
    projectKey,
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

  return { quest };
});

resolver.define('addQuestStep', async (req) => {
  const issueKey = getIssueKeyFromReq(req);
  const stepText = String(req?.payload?.text || '').trim().slice(0, 240);
  if (!stepText) {
    throw new Error('Please enter a verification step description.');
  }

  const [, quest] = await Promise.all([fetchIssue(issueKey), getQuest(issueKey)]);
  if (!quest) {
    throw new Error('Please create a QA Quest card first.');
  }

  const existingSteps = Array.isArray(quest.steps) ? quest.steps : [];
  if (existingSteps.length >= 25) {
    throw new Error('Maximum 25 verification steps per QA Quest.');
  }

  const updated = await saveQuest({
    ...quest,
    status: QUEST_STATUS.OPEN,
    steps: [
      ...existingSteps,
      { id: `step-${Date.now()}`, text: stepText, done: false },
    ],
  });

  return { quest: updated };
});

resolver.define('toggleQuestStep', async (req) => {
  const issueKey = getIssueKeyFromReq(req);
  const stepId = req?.payload?.stepId;
  const done = Boolean(req?.payload?.done);

  const [, quest] = await Promise.all([fetchIssue(issueKey), getQuest(issueKey)]);
  if (!quest) {
    throw new Error('QA Quest card not found.');
  }

  const steps = (quest.steps || []).map((step) =>
    step.id === stepId ? { ...step, done } : step
  );

  const updated = await saveQuest({
    ...quest,
    status: done ? quest.status : QUEST_STATUS.OPEN,
    steps,
  });

  return { quest: updated };
});

resolver.define('completeQuest', async (req) => {
  const issueKey = getIssueKeyFromReq(req);
  const [, quest, user] = await Promise.all([
    fetchIssue(issueKey),
    getQuest(issueKey),
    getCurrentUser(),
  ]);
  if (!quest) {
    throw new Error('QA Quest card not found.');
  }

  const steps = Array.isArray(quest.steps) ? quest.steps : [];
  if (steps.length === 0 || !steps.every((s) => s.done)) {
    throw new Error('Please complete all verification steps before marking this quest verified.');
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

  const updated = await saveQuest({
    ...quest,
    status: QUEST_STATUS.VERIFIED,
    verifiedBy: user.displayName,
    verifiedAt,
    verifiedCommentId: commentInfo.id,
  });

  const projectKey = quest.projectKey || extractProjectKey(issueKey);
  await appendBattleLog(projectKey, {
    type: 'QUEST_VERIFIED',
    actor: user.displayName,
    issueKey,
    summary: quest.issueSummary || issueKey,
    detail: `Quest verified by ${user.displayName}`,
  }).catch(() => {});

  return {
    quest: updated,
    commentId: commentInfo.id,
  };
});

resolver.define('createDraftSpec', async (req) => {
  const issueKey = getIssueKeyFromReq(req);
  const projectKey = extractProjectKey(issueKey);
  const [issue, existingVerdict, settings, user] = await Promise.all([
    fetchIssue(issueKey),
    getVerdict(issueKey),
    getProjectSettings(projectKey),
    getCurrentUser().catch(() => ({ displayName: 'QA Reviewer' })),
  ]);

  const space = await getDefaultSpace({
    preferredSpaceId: settings?.confluenceSpaceId || '',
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

  const resolvedProjectKey = issue.projectKey || projectKey;
  const savedVerdict = await saveVerdict({
    ...(existingVerdict || {}),
    issueKey,
    projectKey: resolvedProjectKey,
    issueSummary: issue.summary,
    verdict: existingVerdict?.verdict || VERDICTS.DESIGN_GAP,
    rationale:
      existingVerdict?.rationale ||
      `Created draft Confluence spec "${page.title}" to resolve the specification gap.`,
    citations: mergedCitations,
    judgeTone: existingVerdict?.judgeTone ?? true,
    source: existingVerdict?.source || 'panel-spec-draft',
  });

  await appendBattleLog(resolvedProjectKey, {
    type: 'SPEC_DRAFT',
    actor: user.displayName,
    issueKey,
    summary: page.title,
    detail: `Created Confluence draft spec in ${space.name || space.key || 'Confluence'}`,
  }).catch(() => {});

  return {
    page,
    verdict: savedVerdict,
  };
});

export const handler = resolver.getDefinitions();
