import { kvs, WhereConditions } from '@forge/kvs';

export function extractProjectKey(issueKey) {
  if (!issueKey || typeof issueKey !== 'string') return 'UNKNOWN';
  const idx = issueKey.indexOf('-');
  return idx > 0 ? issueKey.slice(0, idx).toUpperCase() : issueKey.toUpperCase();
}

export function verdictKey(projectKey, issueKey) {
  return `verdict:${projectKey}:${issueKey}`;
}

export function questKey(projectKey, issueKey) {
  return `quest:${projectKey}:${issueKey}`;
}

async function listByPrefix(prefix) {
  const items = [];
  let cursor;

  do {
    let queryBuilder = kvs
      .query()
      .where('key', WhereConditions.beginsWith(prefix))
      .limit(100);

    if (cursor) {
      queryBuilder = queryBuilder.cursor(cursor);
    }

    const page = await queryBuilder.getMany();
    if (Array.isArray(page?.results)) {
      for (const entry of page.results) {
        if (entry?.value) {
          items.push(entry.value);
        }
      }
    }
    cursor = page?.nextCursor || null;
  } while (cursor);

  return items;
}

export async function getVerdict(issueKey) {
  const projectKey = extractProjectKey(issueKey);
  return kvs.get(verdictKey(projectKey, issueKey));
}

export async function saveVerdict(record) {
  const projectKey = record.projectKey || extractProjectKey(record.issueKey);
  const payload = {
    ...record,
    projectKey,
    updatedAt: new Date().toISOString(),
  };
  await kvs.set(verdictKey(projectKey, record.issueKey), payload);
  return payload;
}

export async function listProjectVerdicts(projectKey) {
  return listByPrefix(`verdict:${String(projectKey).toUpperCase()}:`);
}

export async function getQuest(issueKey) {
  const projectKey = extractProjectKey(issueKey);
  return kvs.get(questKey(projectKey, issueKey));
}

export async function saveQuest(quest) {
  const projectKey = quest.projectKey || extractProjectKey(quest.issueKey);
  const payload = {
    ...quest,
    projectKey,
    updatedAt: new Date().toISOString(),
  };
  await kvs.set(questKey(projectKey, quest.issueKey), payload);
  return payload;
}

export async function listProjectQuests(projectKey) {
  return listByPrefix(`quest:${String(projectKey).toUpperCase()}:`);
}

export function cycleKey(projectKey) {
  return `cycle:${String(projectKey).toUpperCase()}`;
}

export async function getPatchCycle(projectKey) {
  return kvs.get(cycleKey(projectKey));
}

export async function resetPatchCycle(projectKey) {
  const keyUpper = String(projectKey).toUpperCase();
  const payload = {
    projectKey: keyUpper,
    startedAt: new Date().toISOString(),
  };
  await kvs.set(cycleKey(keyUpper), payload);
  return payload;
}

export function settingsKey(projectKey) {
  return `settings:${String(projectKey).toUpperCase()}`;
}

export async function getProjectSettings(projectKey) {
  return kvs.get(settingsKey(projectKey));
}

export async function saveProjectSettings(projectKey, settings) {
  const keyUpper = String(projectKey).toUpperCase();
  const payload = {
    ...settings,
    projectKey: keyUpper,
    updatedAt: new Date().toISOString(),
  };
  await kvs.set(settingsKey(keyUpper), payload);
  return payload;
}

export async function deleteProjectSettings(projectKey) {
  await kvs.delete(settingsKey(projectKey));
}

export function logKey(projectKey) {
  return `log:${String(projectKey).toUpperCase()}`;
}

export async function getBattleLog(projectKey) {
  const entries = await kvs.get(logKey(projectKey));
  return Array.isArray(entries) ? entries : [];
}

export async function appendBattleLog(projectKey, entry) {
  const keyUpper = String(projectKey).toUpperCase();
  const current = await getBattleLog(keyUpper);
  const nextEntry = {
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  const updated = [nextEntry, ...current].slice(0, 20);
  await kvs.set(logKey(keyUpper), updated);
  return updated;
}
