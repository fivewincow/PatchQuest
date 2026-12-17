import { VERDICT_META, mergeProjectSettings } from './constants.js';

function textNode(text, marks) {
  const node = { type: 'text', text: String(text || '') };
  if (Array.isArray(marks) && marks.length > 0) {
    node.marks = marks;
  }
  return node;
}

function paragraph(nodes) {
  return { type: 'paragraph', content: nodes };
}

function isSafeHttpUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
}

function interpolateIssueKey(template, issueKey) {
  return String(template || '').replace(/\{issueKey\}/gi, String(issueKey || ''));
}

/**
 * Builds a Jira Atlassian Document Format (ADF) comment for a Bug Court verdict.
 */
export function buildVerdictCommentAdf({
  issueKey,
  verdict,
  rationale,
  citations = [],
  judgeTone = true,
  settings = null,
}) {
  const merged = mergeProjectSettings(settings);
  const meta = VERDICT_META[verdict] || {
    label: verdict,
    koLabel: verdict,
    courtTitle: verdict,
  };

  const content = [];

  if (judgeTone) {
    const header = interpolateIssueKey(merged.judgePrefix, issueKey);
    content.push(
      paragraph([
        textNode('[Bug Court] ', [{ type: 'strong' }]),
        textNode(header),
      ])
    );
    content.push(
      paragraph([
        textNode('Verdict: ', [{ type: 'strong' }]),
        textNode(meta.courtTitle, [{ type: 'strong' }]),
      ])
    );
  } else {
    const header = interpolateIssueKey(merged.neutralPrefix, issueKey);
    content.push(
      paragraph([
        textNode('[PatchQuest Triage] ', [{ type: 'strong' }]),
        textNode(`${header} ${meta.label}`, [{ type: 'strong' }]),
      ])
    );
  }

  content.push(
    paragraph([
      textNode(judgeTone ? 'Opinion: ' : 'Rationale: ', [{ type: 'strong' }]),
      textNode(rationale || 'Evaluated against related Confluence specifications.'),
    ])
  );

  if (Array.isArray(citations) && citations.length > 0) {
    content.push(
      paragraph([
        textNode(
          judgeTone ? 'Admitted Evidence (Confluence):' : 'Confluence References:',
          [{ type: 'strong' }]
        ),
      ])
    );

    const listItems = citations.slice(0, 5).map((cite) => {
      const title = cite?.title || 'Confluence Spec';
      const nodes = isSafeHttpUrl(cite?.url)
        ? [textNode(title, [{ type: 'link', attrs: { href: cite.url.trim() } }])]
        : [textNode(title)];

      if (cite?.excerpt) {
        nodes.push(textNode(`: "${String(cite.excerpt).slice(0, 140)}"`));
      }
      return { type: 'listItem', content: [paragraph(nodes)] };
    });

    content.push({ type: 'bulletList', content: listItems });
  } else {
    content.push(
      paragraph([
        textNode('References: No matching Confluence spec document was found.', [{ type: 'em' }]),
      ])
    );
  }

  return {
    type: 'doc',
    version: 1,
    content,
  };
}

/**
 * Builds a Jira ADF comment recording a completed QA Quest verification checklist.
 */
export function buildQuestVerifiedCommentAdf({
  issueKey,
  verdict,
  steps = [],
  verifiedBy = 'QA Reviewer',
  verifiedAt,
}) {
  const meta = VERDICT_META[verdict] || { label: verdict || 'QA Quest' };
  const timestamp = verifiedAt || new Date().toISOString();

  const content = [
    paragraph([
      textNode('[QA Verified] ', [{ type: 'strong' }]),
      textNode(`${issueKey} (${meta.label}) quest verification completed.`),
    ]),
    paragraph([
      textNode('Verified by: ', [{ type: 'strong' }]),
      textNode(`${verifiedBy}  |  `),
      textNode('Completed at: ', [{ type: 'strong' }]),
      textNode(timestamp),
    ]),
  ];

  if (Array.isArray(steps) && steps.length > 0) {
    content.push({
      type: 'bulletList',
      content: steps.map((step) => ({
        type: 'listItem',
        content: [
          paragraph([
            textNode(step.done ? '[x] ' : '[ ] '),
            textNode(step.text || ''),
          ]),
        ],
      })),
    });
  }

  return {
    type: 'doc',
    version: 1,
    content,
  };
}
