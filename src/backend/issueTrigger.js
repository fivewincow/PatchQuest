import { buildVerdictCommentAdf } from '../shared/commentFormatter.js';
import { searchSpecs } from './services/confluenceService.js';
import { fetchIssue, isBugIssue, postIssueComment } from './services/jiraService.js';
import { extractKeywords, runQuickSpecJudge } from './services/quickJudge.js';
import {
  appendBattleLog,
  extractProjectKey,
  getProjectSettings,
  getVerdict,
  saveVerdict,
} from './services/storageService.js';

export async function onIssueCreated(event) {
  const issueKey = event?.issue?.key;
  if (!issueKey) {
    return { skipped: true, reason: 'missing-issue-key' };
  }

  try {
    const issue = await fetchIssue(issueKey, { asApp: true });
    if (!isBugIssue(issue)) {
      return { skipped: true, reason: 'not-a-bug', issueKey };
    }

    const existing = await getVerdict(issueKey);
    if (existing) {
      return { skipped: true, reason: 'already-judged', issueKey };
    }

    const projectKey = issue.projectKey || extractProjectKey(issueKey);
    const keywords = extractKeywords(`${issue.summary} ${issue.plainDescription}`, 5);
    const query = keywords.join(' ') || issue.summary;
    const settings = await getProjectSettings(projectKey);
    const specResult = await searchSpecs({
      query,
      spaceKey: settings?.confluenceSpaceKey || '',
      spaceId: settings?.confluenceSpaceId || '',
      limit: 5,
      asApp: true,
    });
    const judgment = runQuickSpecJudge(issue, specResult);
    if (judgment.searchError || (specResult.warning && specResult.items.length === 0)) {
      return {
        skipped: true,
        reason: 'confluence-unavailable',
        issueKey,
        warning: specResult.warning || judgment.warning || null,
      };
    }

    const safeCitations = settings?.confluenceSpaceId
      ? judgment.citations
      : judgment.citations.map((c) => ({ ...c, excerpt: '' }));

    let commentInfo = null;
    try {
      const adf = buildVerdictCommentAdf({
        issueKey,
        verdict: judgment.verdict,
        rationale: judgment.rationale,
        citations: safeCitations,
        judgeTone: true,
        settings,
      });
      commentInfo = await postIssueComment(issueKey, adf, { asApp: true });
    } catch (commentErr) {
      console.warn(`Auto Bug Court comment skipped for ${issueKey}:`, commentErr?.message || commentErr);
    }

    const saved = await saveVerdict({
      issueKey,
      projectKey,
      issueSummary: issue.summary,
      verdict: judgment.verdict,
      rationale: judgment.rationale,
      citations: safeCitations,
      judgeTone: true,
      autoJudged: true,
      source: 'auto-trigger',
      ...(commentInfo
        ? {
            lastCommentId: commentInfo.id,
            lastCommentedAt: commentInfo.created || new Date().toISOString(),
          }
        : {}),
    });

    await appendBattleLog(projectKey, {
      type: 'AUTO_VERDICT',
      actor: 'Auto-Triage',
      issueKey,
      summary: issue.summary,
      detail: `Auto-triage ruled ${saved.verdict} (${safeCitations.length} spec match${safeCitations.length === 1 ? '' : 'es'})`,
    }).catch(() => {});

    return {
      ok: true,
      issueKey,
      verdict: saved.verdict,
      commentPosted: Boolean(commentInfo),
    };
  } catch (err) {
    console.warn(`Auto Bug Court trigger skipped for ${issueKey}:`, err?.message || err);
    return { ok: false, issueKey, error: err?.message || 'auto-trigger-failed' };
  }
}
