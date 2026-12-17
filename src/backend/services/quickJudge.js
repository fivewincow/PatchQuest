import { DEFAULT_QUEST_STEPS, VERDICTS } from '../../shared/constants.js';

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'when', 'then', 'into', 'not',
  'are', 'was', 'were', 'has', 'have', 'had', 'bug', 'issue', 'error', 'should', 'would',
  'does', 'did', 'can', 'could', 'user', 'users', 'page', 'button', 'click', 'clicks',
  '이슈', '버그', '오류', '발생', '화면', '버튼', '클릭', '사용자', '경우', '확인', '필요',
]);

export function extractKeywords(text, maxTerms = 5) {
  const tokens = String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !/^\d+$/.test(t) && !STOPWORDS.has(t));

  const seen = new Set();
  const unique = [];
  for (const token of tokens) {
    if (!seen.has(token)) {
      seen.add(token);
      unique.push(token);
      if (unique.length >= maxTerms) break;
    }
  }
  return unique;
}

const HARD_CRASH_RE =
  /(crash|exception|500|404|undefined|null|freeze|크래시|먹통|깨짐)/i;
const BUG_SIGNAL_RE =
  /(crash|exception|500|404|undefined|null|freeze|broken|fail|fails|failed|cannot|can't|regression|오류|크래시|먹통|깨짐|실패|누락|안됨|불가)/i;
const POLICY_VIOLATION_RE =
  /\b(?:(?:accepts?|allows?)\s+(?:two|multiple|duplicate|more than one)|exceeds?|bypass(?:es|ed)?|double[-\s]?appl(?:y|ies|ied|ying|ication)?)\b|두\s*장|중복\s*적용됨|동시에\s*적용|초과\s*적용/i;
const DESIGN_INTENT_RE =
  /(intended|by design|expected|policy|at most|spec states|as designed|default behavior|not supported|의도|정책|원래|정상 동작|스펙상|불가|제한|최대)/i;
const GAP_SIGNAL_RE =
  /(unclear|ambiguous|missing spec|not defined|edge case|tbd|no spec|기획 누락|정의되지|모호|기준 없음|미정)/i;

/**
 * Deterministic Quick Spec Judge for 1-click UI Panel triage when Rovo chat isn't used directly.
 */
export function runQuickSpecJudge(issue, specResult) {
  const items = Array.isArray(specResult?.items) ? specResult.items : [];
  if (!items.length && specResult?.warning?.trim()) {
    return {
      verdict: null,
      searchError: true,
      warning: specResult.warning,
      rationale: specResult.warning,
      citations: [],
      suggestedSteps: [],
      source: 'quick-scan',
    };
  }

  const issueText = `${issue?.summary || ''} ${issue?.plainDescription || ''}`.trim();
  const keywords = extractKeywords(issueText, 6);
  const clearFailure = HARD_CRASH_RE.test(issueText) || POLICY_VIOLATION_RE.test(issueText);
  const bugSignal = BUG_SIGNAL_RE.test(issueText);
  const gapSignal = GAP_SIGNAL_RE.test(issueText);

  const ranked = items
    .filter((item) => item?.title && !/^\s*\[Spec Draft\]/i.test(item.title))
    .map((item) => {
      const text = `${item.title} ${item.excerpt || ''}`.toLowerCase();
      return { item, text, matches: keywords.filter((kw) => text.includes(kw)) };
    })
    .sort((a, b) => b.matches.length - a.matches.length);

  const citations = ranked.slice(0, 3).map(({ item }) => ({
    title: item.title,
    url: item.url,
    excerpt: item.excerpt,
  }));
  const bestSpec = ranked[0];
  let verdict;
  let rationale;

  if (!bestSpec) {
    verdict = clearFailure || (bugSignal && !gapSignal) ? VERDICTS.REAL_BUG : VERDICTS.DESIGN_GAP;
    rationale = verdict === VERDICTS.DESIGN_GAP
      ? `No confirmed Confluence spec matched (${keywords.join(', ') || issue?.summary}). Classified as Design Gap.`
      : 'No confirmed spec was found, but the report describes a failure. Provisionally ruled Real Bug.';
  } else {
    const { item, text, matches } = bestSpec;
    if (clearFailure) {
      verdict = VERDICTS.REAL_BUG;
      rationale = `The report describes a crash or policy violation. Closest spec is "${item.title}". Ruled Real Bug.`;
    } else if (gapSignal || !matches.length) {
      verdict = VERDICTS.DESIGN_GAP;
      rationale = `Found "${item.title}", but it lacks clear rules for (${keywords.join(', ')}). Ruled Design Gap.`;
    } else if (bugSignal && DESIGN_INTENT_RE.test(text)) {
      verdict = VERDICTS.WORKING_AS_INTENDED;
      rationale = `Observed behavior matches the documented policy in "${item.title}" (${matches.join(', ')}). Ruled Working as Intended.`;
    } else {
      verdict = VERDICTS.REAL_BUG;
      rationale = `Reported failure conflicts with "${item.title}" (${matches.join(', ')}). Ruled Real Bug.`;
    }
  }

  return {
    verdict,
    rationale,
    citations,
    suggestedSteps: DEFAULT_QUEST_STEPS[verdict] || [],
    source: 'quick-scan',
  };
}
