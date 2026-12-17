import {
  BOSS_ARCHETYPES,
  QUEST_STATUS,
  VERDICTS,
  mergeProjectSettings,
} from './constants.js';

function isBugLikeIssue(issue) {
  const typeName = (issue?.issueType || '').toLowerCase();
  const labels = Array.isArray(issue?.labels) ? issue.labels : [];
  return (
    typeName.includes('bug') ||
    typeName.includes('버그') ||
    labels.some((l) => String(l).toLowerCase().includes('bug'))
  );
}

function isInCurrentCycle(record, cycleStartedAt) {
  if (!cycleStartedAt) return true;
  const cycleMs = Date.parse(cycleStartedAt);
  if (!Number.isFinite(cycleMs)) return true;
  const ts =
    record?.verifiedAt ||
    record?.resolvedAt ||
    record?.timestamp ||
    record?.updatedAt ||
    record?.createdAt ||
    '';
  const recordMs = Date.parse(ts);
  if (!Number.isFinite(recordMs)) return true;
  return recordMs >= cycleMs;
}

function selectBossProfile({
  hpPercent,
  realBugCount,
  designGapCount,
  openQuestCount,
  untriagedBugCount,
  shipReady,
  hasHighPriorityThreat,
  mergedSettings,
}) {
  if (shipReady) {
    const victoryCustom = mergedSettings.bosses.victory;
    return {
      archetype: 'victory',
      name: victoryCustom.name,
      subtitle: victoryCustom.subtitle,
      damageStage: 'defeated',
      sprite: BOSS_ARCHETYPES.victory.sprites.defeated,
      taunt: victoryCustom.taunts.defeated,
    };
  }

  let damageStage = 'panicking';
  if (hpPercent === 0 || hpPercent >= 70) damageStage = 'enraged';
  else if (hpPercent >= 35) damageStage = 'bruised';

  let archetypeKey = 'crash';
  if (mergedSettings.bossMode !== 'auto' && BOSS_ARCHETYPES[mergedSettings.bossMode]) {
    archetypeKey = mergedSettings.bossMode;
  } else if (untriagedBugCount >= 2) {
    archetypeKey = 'vp';
  } else if (hasHighPriorityThreat && realBugCount < 2) {
    archetypeKey = 'customer';
  } else if (designGapCount > realBugCount && designGapCount >= openQuestCount) {
    archetypeKey = 'phantom';
  } else if (openQuestCount > realBugCount && openQuestCount > designGapCount) {
    archetypeKey = 'slime';
  }

  const archSprites = BOSS_ARCHETYPES[archetypeKey].sprites;
  const customBoss = mergedSettings.bosses[archetypeKey];

  return {
    archetype: archetypeKey,
    name: customBoss.name,
    subtitle: customBoss.subtitle,
    damageStage,
    sprite: archSprites[damageStage],
    taunt: customBoss.taunts[damageStage],
  };
}

/**
 * Aggregates project verdicts, QA quests, and open Jira issues into dynamic Patch Boss Radar state.
 */
export function calculateBossStatus({
  verdicts = [],
  quests = [],
  openIssues = [],
  cycleStartedAt = null,
  settings = null,
}) {
  const mergedSettings = mergeProjectSettings(settings);
  const { realBug: realBugWeight, designGap: designGapWeight, quest: questWeight } =
    mergedSettings.hpWeights;

  const openIssueMap = new Map(
    (Array.isArray(openIssues) ? openIssues : []).map((i) => [i.key, i])
  );

  const activeVerdicts = verdicts.filter((v) => v?.issueKey && openIssueMap.has(v.issueKey));
  const cycleQuests = quests.filter((q) => q?.issueKey && isInCurrentCycle(q, cycleStartedAt));
  const activeQuests = cycleQuests.filter((q) => q.status !== QUEST_STATUS.VERIFIED);

  const verdictByIssue = new Map(activeVerdicts.map((v) => [v.issueKey, v]));
  const questByIssue = new Map(cycleQuests.map((q) => [q.issueKey, q]));

  let realBugCount = 0;
  let designGapCount = 0;
  let workingAsIntendedCount = 0;

  for (const record of activeVerdicts) {
    if (record.verdict === VERDICTS.REAL_BUG) realBugCount += 1;
    else if (record.verdict === VERDICTS.DESIGN_GAP) designGapCount += 1;
    else if (record.verdict === VERDICTS.WORKING_AS_INTENDED) workingAsIntendedCount += 1;
  }

  const openQuestCount = activeQuests.length;
  const verifiedQuestCount = cycleQuests.length - openQuestCount;

  const untriagedIssues = (Array.isArray(openIssues) ? openIssues : []).filter(
    (issue) => isBugLikeIssue(issue) && !verdictByIssue.has(issue.key)
  );
  const untriagedBugCount = untriagedIssues.length;

  const currentHp =
    realBugCount * realBugWeight +
    designGapCount * designGapWeight +
    openQuestCount * questWeight;

  const shipReady = currentHp === 0 && untriagedBugCount === 0;
  let dealtDamage = verifiedQuestCount * questWeight;
  for (const record of verdicts) {
    if (!record?.issueKey || openIssueMap.has(record.issueKey)) continue;
    if (!isInCurrentCycle(record, cycleStartedAt)) continue;
    if (record.verdict === VERDICTS.REAL_BUG) {
      dealtDamage += realBugWeight;
    } else if (record.verdict === VERDICTS.DESIGN_GAP) {
      dealtDamage += designGapWeight;
    }
  }

  const maxHp = currentHp + dealtDamage;
  const hpPercent =
    currentHp === 0
      ? 0
      : Math.max(1, Math.min(100, Math.round((currentHp / maxHp) * 100)));

  let bossPhase = 'DEFEATED';
  let statusBanner = mergedSettings.shipReadyBanner;
  if (currentHp === 0 && !shipReady) {
    bossPhase = 'UNTRIAGED';
    statusBanner = 'Untriaged bugs detected. Run Bug Court before shipping.';
  } else if (hpPercent >= 70) {
    bossPhase = 'ENRAGED';
    statusBanner = 'Release blocked. Unresolved issues keep the boss at full strength.';
  } else if (hpPercent >= 35) {
    bossPhase = 'ACTIVE';
    statusBanner = 'Boss bruised. Resolve remaining bugs and verify open quests.';
  } else if (hpPercent > 0) {
    bossPhase = 'WEAKENED';
    statusBanner = 'Boss weakened. Clear the final checks to reach 0% HP.';
  }

  const debuffs = [];
  if (realBugCount >= 2) {
    debuffs.push({
      key: 'CRITICAL_SWARM',
      label: `Critical Bug Swarm (${realBugCount})`,
      appearance: 'removed',
      detail: `${realBugCount} unresolved Real Bugs affecting release stability.`,
    });
  }
  if (designGapCount >= 1) {
    debuffs.push({
      key: 'SPEC_DRIFT',
      label: `Spec Drift (${designGapCount})`,
      appearance: 'new',
      detail: `${designGapCount} Design Gap(s) require Confluence spec clarification.`,
    });
  }
  if (openQuestCount >= 1) {
    debuffs.push({
      key: 'UNVERIFIED_PATCH',
      label: `Unverified Quests (${openQuestCount})`,
      appearance: 'moved',
      detail: `${openQuestCount} QA verification quest(s) awaiting completion.`,
    });
  }
  if (untriagedBugCount >= 1) {
    debuffs.push({
      key: 'FOG_OF_WAR',
      label: `Untriaged Bugs (${untriagedBugCount})`,
      appearance: 'default',
      detail: `${untriagedBugCount} open bug(s) not yet reviewed in Bug Court.`,
    });
  }
  if (shipReady) {
    debuffs.push({
      key: 'CLEAR_SKIES',
      label: 'All Clear',
      appearance: 'success',
      detail: 'No unresolved Real Bugs, Design Gaps, or open QA quests.',
    });
  }

  const threatKeys = new Set([
    ...activeVerdicts
      .filter((v) => v.verdict !== VERDICTS.WORKING_AS_INTENDED)
      .map((v) => v.issueKey),
    ...activeQuests.map((q) => q.issueKey),
    ...untriagedIssues.map((i) => i.key),
  ]);

  const verdictWeight = (v) => {
    if (v === VERDICTS.REAL_BUG) return realBugWeight;
    if (v === VERDICTS.DESIGN_GAP) return designGapWeight;
    return 0;
  };

  const citedCount = activeVerdicts.filter(
    (v) => Array.isArray(v?.citations) && v.citations.length > 0
  ).length;
  const specCoveragePercent =
    activeVerdicts.length === 0 ? 0 : Math.round((citedCount / activeVerdicts.length) * 100);

  const threats = Array.from(threatKeys)
    .map((issueKey) => {
      const issue = openIssueMap.get(issueKey);
      const verdictRecord = verdictByIssue.get(issueKey);
      const quest = questByIssue.get(issueKey);
      const steps = Array.isArray(quest?.steps) ? quest.steps : [];
      const doneSteps = steps.filter((s) => s.done).length;

      return {
        issueKey,
        summary: issue?.summary || verdictRecord?.issueSummary || quest?.issueSummary || issueKey,
        priority: issue?.priority || 'Medium',
        issueStatus: issue?.status || 'Open',
        verdict: verdictRecord?.verdict || 'UNTRIAGED',
        questStatus: quest ? quest.status : 'NONE',
        questProgress: steps.length > 0 ? `${doneSteps}/${steps.length}` : '-',
        questSteps: steps,
        citations: Array.isArray(verdictRecord?.citations) ? verdictRecord.citations : [],
        rationale: verdictRecord?.rationale || '',
        autoJudged: Boolean(verdictRecord?.autoJudged),
        weight:
          (verdictRecord ? verdictWeight(verdictRecord.verdict) : 5) +
          (quest && quest.status !== QUEST_STATUS.VERIFIED ? questWeight : 0),
      };
    })
    .sort((a, b) => b.weight - a.weight || a.issueKey.localeCompare(b.issueKey));

  const hasHighPriorityThreat = threats.some((t) =>
    /highest|critical|blocker/i.test(String(t?.priority || ''))
  );

  const bossProfile = selectBossProfile({
    hpPercent,
    realBugCount,
    designGapCount,
    openQuestCount,
    untriagedBugCount,
    shipReady,
    hasHighPriorityThreat,
    mergedSettings,
  });

  return {
    hpPercent,
    currentHp,
    maxHp,
    dealtDamage,
    rawHpPoints: currentHp,
    shipReady,
    shipGate: shipReady ? 'READY' : 'BLOCKED',
    bossPhase,
    statusBanner,
    bossProfile,
    cycleStartedAt,
    counts: {
      realBugCount,
      designGapCount,
      workingAsIntendedCount,
      openQuestCount,
      verifiedQuestCount,
      untriagedBugCount,
      specCoveragePercent,
      openIssueCount: Array.isArray(openIssues) ? openIssues.length : 0,
    },
    debuffs,
    threats,
  };
}

/**
 * Aggregates per-contributor QA damage, verified quests, resolved issues, draft specs, and verdicts.
 */
export function calculateLeaderboard({
  verdicts = [],
  quests = [],
  battleLog = [],
  cycleStartedAt = null,
  settings = null,
}) {
  const mergedSettings = mergeProjectSettings(settings);
  const questWeight = mergedSettings.hpWeights.quest;
  const statsByActor = new Map();

  const ensureActor = (rawName) => {
    const name = String(rawName || '').trim();
    if (!name || name === 'Auto-Triage') return null;
    if (!statsByActor.has(name)) {
      statsByActor.set(name, {
        name,
        damageDealt: 0,
        questsVerified: 0,
        issuesResolved: 0,
        specsDrafted: 0,
        verdictsRuled: 0,
      });
    }
    return statsByActor.get(name);
  };

  const countedQuestIssues = new Set();
  for (const quest of Array.isArray(quests) ? quests : []) {
    if (quest?.status !== QUEST_STATUS.VERIFIED) continue;
    if (!isInCurrentCycle(quest, cycleStartedAt)) continue;
    const entry = ensureActor(quest.verifiedBy || 'QA Reviewer');
    if (!entry) continue;
    entry.questsVerified += 1;
    entry.damageDealt += questWeight;
    if (quest.issueKey) {
      countedQuestIssues.add(quest.issueKey);
    }
  }

  const resolvedIssueSet = new Set();
  for (const v of Array.isArray(verdicts) ? verdicts : []) {
    if (!v?.resolvedAt || !v.resolvedBy || !isInCurrentCycle(v, cycleStartedAt)) continue;
    if (v.issueKey && resolvedIssueSet.has(v.issueKey)) continue;
    const entry = ensureActor(v.resolvedBy);
    if (!entry) continue;
    entry.issuesResolved += 1;
    const weight = v.verdict === VERDICTS.REAL_BUG ? mergedSettings.hpWeights.realBug
      : v.verdict === VERDICTS.DESIGN_GAP ? mergedSettings.hpWeights.designGap : 0;
    entry.damageDealt += Number(v.resolvedDamage) || weight;
    if (v.issueKey) resolvedIssueSet.add(v.issueKey);
  }

  for (const logItem of Array.isArray(battleLog) ? battleLog : []) {
    if (!isInCurrentCycle(logItem, cycleStartedAt)) continue;
    if (logItem?.type === 'ISSUE_RESOLVED' && logItem.issueKey && resolvedIssueSet.has(logItem.issueKey)) {
      continue;
    }
    const entry = ensureActor(logItem?.actor);
    if (!entry) continue;

    switch (logItem.type) {
      case 'ISSUE_RESOLVED':
        entry.issuesResolved += 1;
        entry.damageDealt += Number(logItem.damage) || 0;
        if (logItem.issueKey) resolvedIssueSet.add(logItem.issueKey);
        break;
      case 'SPEC_DRAFT':
        entry.specsDrafted += 1;
        break;
      case 'VERDICT':
        entry.verdictsRuled += 1;
        break;
      case 'QUEST_VERIFIED':
        if (!logItem.issueKey || !countedQuestIssues.has(logItem.issueKey)) {
          entry.questsVerified += 1;
          entry.damageDealt += questWeight;
          if (logItem.issueKey) {
            countedQuestIssues.add(logItem.issueKey);
          }
        }
        break;
      default:
        break;
    }
  }

  const ranked = Array.from(statsByActor.values())
    .sort(
      (a, b) =>
        b.damageDealt - a.damageDealt ||
        b.questsVerified - a.questsVerified ||
        b.issuesResolved - a.issuesResolved ||
        b.specsDrafted - a.specsDrafted ||
        b.verdictsRuled - a.verdictsRuled ||
        a.name.localeCompare(b.name)
    )
    .slice(0, 10);

  const topDamage = ranked[0]?.damageDealt || 0;
  return ranked.map((row, idx) => ({
    ...row,
    rank: idx + 1,
    sharePercent:
      row.damageDealt > 0 && topDamage > 0
        ? Math.max(8, Math.round((row.damageDealt / topDamage) * 100))
        : 0,
  }));
}
