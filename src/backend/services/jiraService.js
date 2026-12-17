import api, { route } from '@forge/api';

export function adfToPlainText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) {
    return node.map(adfToPlainText).filter(Boolean).join(' ');
  }
  if (typeof node === 'object') {
    if (node.type === 'text' && node.text) {
      return node.text;
    }
    if (node.type === 'hardBreak') {
      return '\n';
    }
    if (Array.isArray(node.content)) {
      const inner = node.content.map(adfToPlainText).filter(Boolean).join(' ');
      return node.type === 'paragraph' || node.type === 'listItem' ? `${inner}\n` : inner;
    }
  }
  return '';
}

export function isBugIssue(issue) {
  const typeName = String(issue?.issueType || '').toLowerCase();
  const labels = Array.isArray(issue?.labels) ? issue.labels : [];
  return (
    typeName.includes('bug') ||
    typeName.includes('버그') ||
    labels.some((l) => String(l).toLowerCase().includes('bug'))
  );
}

function normalizeIssue(rawIssue) {
  const fields = rawIssue?.fields || {};
  return {
    id: rawIssue?.id,
    key: rawIssue?.key,
    summary: fields.summary || '',
    plainDescription: adfToPlainText(fields.description).trim(),
    status: fields.status?.name || 'Open',
    statusCategory: fields.status?.statusCategory?.key || '',
    priority: fields.priority?.name || 'Medium',
    issueType: fields.issuetype?.name || 'Bug',
    labels: Array.isArray(fields.labels) ? fields.labels : [],
    projectKey: fields.project?.key || (rawIssue?.key ? rawIssue.key.split('-')[0] : ''),
    assignee: fields.assignee?.displayName || 'Unassigned',
  };
}

export async function fetchIssue(issueKey, { asApp = false } = {}) {
  const client = asApp ? api.asApp() : api.asUser();
  const response = await client.requestJira(
    route`/rest/api/3/issue/${issueKey}?fields=summary,description,status,priority,issuetype,labels,project,assignee`,
    {
      headers: { Accept: 'application/json' },
    }
  );

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Jira issue fetch failed (${response.status}): ${body}`);
  }

  const data = await response.json();
  return normalizeIssue(data);
}

export async function fetchOpenProjectIssues(projectKey, { asApp = false } = {}) {
  const safeKey = String(projectKey || '').replace(/[^A-Za-z0-9_-]/g, '');
  if (!safeKey) return [];

  const jql = `project = "${safeKey}" AND statusCategory != Done ORDER BY updated DESC`;
  const client = asApp ? api.asApp() : api.asUser();
  const collected = [];
  let nextPageToken = null;

  for (let page = 0; page < 10; page += 1) {
    const body = {
      jql,
      maxResults: 100,
      fields: ['summary', 'status', 'priority', 'issuetype', 'labels', 'project'],
      ...(nextPageToken ? { nextPageToken } : {}),
    };

    const response = await client.requestJira(route`/rest/api/3/search/jql`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const errBody = await response.text();
      throw new Error(`Jira JQL search failed (${response.status}): ${errBody}`);
    }

    const data = await response.json();
    const issues = Array.isArray(data?.issues) ? data.issues : [];
    for (const raw of issues) {
      collected.push(normalizeIssue(raw));
    }

    if (!data?.nextPageToken || data?.isLast === true || issues.length === 0) {
      break;
    }
    nextPageToken = data.nextPageToken;
  }

  return collected;
}

export async function verifyProjectAccess(projectKey) {
  const safeKey = String(projectKey || '').replace(/[^A-Za-z0-9_-]/g, '');
  if (!safeKey) {
    throw new Error('Could not resolve Jira project key.');
  }
  const response = await api.asUser().requestJira(route`/rest/api/3/project/${safeKey}`, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) {
    throw new Error(`You do not have access to Jira project ${safeKey} (${response.status}).`);
  }
  return response.json();
}

export async function postIssueComment(issueKey, adfBody, { asApp = false } = {}) {
  const client = asApp ? api.asApp() : api.asUser();
  const response = await client.requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ body: adfBody }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Jira comment post failed (${response.status}): ${body}`);
  }

  const data = await response.json();
  return {
    id: data?.id,
    created: data?.created,
  };
}

export async function getCurrentUser() {
  try {
    const response = await api.asUser().requestJira(route`/rest/api/3/myself`, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      return { displayName: 'QA Reviewer' };
    }
    const data = await response.json();
    return {
      accountId: data?.accountId,
      displayName: data?.displayName || 'QA Reviewer',
    };
  } catch {
    return { displayName: 'QA Reviewer' };
  }
}

export async function transitionIssueToDone(issueKey, { asApp = false } = {}) {
  const client = asApp ? api.asApp() : api.asUser();
  const listRes = await client.requestJira(
    route`/rest/api/3/issue/${issueKey}/transitions?expand=transitions.fields`,
    {
      headers: { Accept: 'application/json' },
    }
  );

  if (!listRes.ok) {
    const body = await listRes.text();
    throw new Error(`Failed to fetch Jira transitions (${listRes.status}): ${body}`);
  }

  const listData = await listRes.json();
  const transitions = Array.isArray(listData?.transitions) ? listData.transitions : [];
  const target = transitions.find((t) => t?.to?.statusCategory?.key === 'done');

  if (!target) {
    throw new Error(`No Done workflow transition available for ${issueKey}. Complete it directly in Jira.`);
  }

  const requiredFields = Object.entries(target.fields || {})
    .filter(([, meta]) => Boolean(meta?.required) && !meta?.hasDefaultValue)
    .map(([key]) => meta?.name || key);

  if (requiredFields.length > 0) {
    throw new Error(
      `Jira requires fields (${requiredFields.join(', ')}) to move ${issueKey} to Done. Transition it directly in the Jira issue view.`
    );
  }

  const postRes = await client.requestJira(route`/rest/api/3/issue/${issueKey}/transitions`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ transition: { id: target.id } }),
  });

  if (!postRes.ok) {
    const body = await postRes.text();
    throw new Error(`Failed to transition ${issueKey} (${postRes.status}): ${body}`);
  }

  return {
    transitionId: target.id,
    statusName: target.to?.name || target.name || 'Done',
  };
}
