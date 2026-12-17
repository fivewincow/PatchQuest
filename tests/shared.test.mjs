import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateBossStatus, calculateLeaderboard } from '../src/shared/bossMath.js';
import { QUEST_STATUS, VERDICTS, mergeProjectSettings } from '../src/shared/constants.js';
import {
  buildQuestVerifiedCommentAdf,
  buildVerdictCommentAdf,
} from '../src/shared/commentFormatter.js';
import { runQuickSpecJudge } from '../src/backend/services/quickJudge.js';
import { isBugIssue } from '../src/backend/services/jiraService.js';
import {
  buildDraftSpecHtml,
  buildExcerptSnippet,
  buildReleaseReportHtml,
  decodeHtmlEntities,
  filterRelevantSpecs,
  isGeneratedPatchQuestPage,
} from '../src/backend/services/confluenceService.js';

test('calculateBossStatus returns 0% HP, victory sprite, and Ship with confidence when clear', () => {
  const result = calculateBossStatus({
    verdicts: [
      { issueKey: 'PQ-1', verdict: VERDICTS.WORKING_AS_INTENDED },
      { issueKey: 'PQ-2', verdict: VERDICTS.REAL_BUG }, // closed issue not in openIssues
    ],
    quests: [],
    openIssues: [{ key: 'PQ-1', summary: 'Expected redirect', issueType: 'Bug', labels: [] }],
  });

  assert.equal(result.hpPercent, 0);
  assert.equal(result.bossPhase, 'DEFEATED');
  assert.equal(result.statusBanner, 'Ready to ship.');
  assert.equal(result.bossProfile.archetype, 'victory');
  assert.equal(result.bossProfile.damageStage, 'defeated');
  assert.equal(result.bossProfile.sprite, './sprites/victory_ship.png');
  assert.equal(result.counts.realBugCount, 0);
  assert.equal(result.counts.untriagedBugCount, 0);
  assert.equal(result.debuffs[0].key, 'CLEAR_SKIES');
  assert.equal(result.debuffs[0].label, 'All Clear');
});

test('calculateBossStatus selects Sir Crash-a-Lot enraged when Real Bugs dominate at high HP', () => {
  const openIssues = [
    { key: 'PQ-10', summary: 'Crash on save', issueType: 'Bug', priority: 'High', labels: [] },
    { key: 'PQ-11', summary: 'Token leak', issueType: 'Bug', priority: 'Highest', labels: [] },
    { key: 'PQ-12', summary: 'Missing retry policy', issueType: 'Bug', priority: 'Medium', labels: [] },
    { key: 'PQ-13', summary: 'Login spinner stuck', issueType: 'Bug', priority: 'Low', labels: [] },
    { key: 'PQ-14', summary: 'Extra bug', issueType: 'Bug', priority: 'High', labels: [] },
  ];

  const verdicts = [
    { issueKey: 'PQ-10', verdict: VERDICTS.REAL_BUG },
    { issueKey: 'PQ-11', verdict: VERDICTS.REAL_BUG },
    { issueKey: 'PQ-14', verdict: VERDICTS.REAL_BUG },
    { issueKey: 'PQ-12', verdict: VERDICTS.DESIGN_GAP },
  ];

  const quests = [
    {
      issueKey: 'PQ-10',
      status: QUEST_STATUS.OPEN,
      steps: [{ id: '1', text: 'Repro', done: true }, { id: '2', text: 'Fix', done: false }],
    },
    {
      issueKey: 'PQ-11',
      status: QUEST_STATUS.VERIFIED,
      steps: [{ id: '1', text: 'Repro', done: true }],
    },
  ];

  // currentHp: 3 * 25 + 1 * 15 + 1 * 15 = 105, dealtDamage (verified PQ-11 quest): 15, maxHp: 120 -> 88%
  const result = calculateBossStatus({ verdicts, quests, openIssues });

  assert.equal(result.currentHp, 105);
  assert.equal(result.maxHp, 120);
  assert.equal(result.hpPercent, 88);
  assert.equal(result.bossPhase, 'ENRAGED');
  assert.equal(result.bossProfile.archetype, 'crash');
  assert.equal(result.bossProfile.damageStage, 'enraged');
  assert.equal(result.bossProfile.sprite, './sprites/crash_enraged.png');
  assert.equal(result.counts.realBugCount, 3);
  assert.equal(result.counts.designGapCount, 1);
  assert.equal(result.counts.openQuestCount, 1);
  assert.equal(result.counts.verifiedQuestCount, 1);
  assert.equal(result.counts.untriagedBugCount, 1);

  const debuffKeys = result.debuffs.map((d) => d.key);
  assert.ok(debuffKeys.includes('CRITICAL_SWARM'));
  assert.ok(debuffKeys.includes('SPEC_DRIFT'));
  assert.ok(debuffKeys.includes('UNVERIFIED_PATCH'));
  assert.ok(debuffKeys.includes('FOG_OF_WAR'));
  assert.equal(result.threats[0].issueKey, 'PQ-10');
  assert.equal(result.threats[0].questProgress, '1/2');
});

test('calculateBossStatus starts a new bug at 100% HP and transitions bruised -> panicking dynamically', () => {
  // 1 open Real Bug (25 HP), 0 dealt -> 100% ENRAGED (even with 1 bug!)
  const freshSingleBug = calculateBossStatus({
    verdicts: [
      { issueKey: 'PQ-1', verdict: VERDICTS.REAL_BUG, updatedAt: '2026-12-17T08:00:00.000Z' },
      { issueKey: 'PQ-OLD', verdict: VERDICTS.REAL_BUG, updatedAt: '2026-12-16T08:00:00.000Z' }, // old cycle
    ],
    quests: [],
    openIssues: [{ key: 'PQ-1', summary: 'Crash', issueType: 'Bug', labels: [] }],
    cycleStartedAt: '2026-12-17T07:00:00.000Z',
  });
  assert.equal(freshSingleBug.currentHp, 25);
  assert.equal(freshSingleBug.maxHp, 25);
  assert.equal(freshSingleBug.hpPercent, 100);
  assert.equal(freshSingleBug.bossProfile.damageStage, 'enraged');

  // 1 open Real Bug (25 HP) + 1 verified quest (15 dealt) -> 25/40 = 63% -> bruised
  const bruisedResult = calculateBossStatus({
    verdicts: [{ issueKey: 'PQ-1', verdict: VERDICTS.REAL_BUG }],
    quests: [{ issueKey: 'PQ-1', status: QUEST_STATUS.VERIFIED, steps: [] }],
    openIssues: [{ key: 'PQ-1', summary: 'Crash', issueType: 'Bug', labels: [] }],
  });
  assert.equal(bruisedResult.hpPercent, 63);
  assert.equal(bruisedResult.bossProfile.archetype, 'crash');
  assert.equal(bruisedResult.bossProfile.damageStage, 'bruised');
  assert.equal(bruisedResult.bossProfile.sprite, './sprites/crash_bruised.png');

  // 1 open Design Gap (15 HP) + 2 closed Real Bugs (50 dealt) -> 15/65 = 23% -> phantom panicking
  const phantomPanicking = calculateBossStatus({
    verdicts: [
      { issueKey: 'PQ-1', verdict: VERDICTS.DESIGN_GAP },
      { issueKey: 'PQ-2', verdict: VERDICTS.REAL_BUG },
      { issueKey: 'PQ-3', verdict: VERDICTS.REAL_BUG },
    ],
    quests: [],
    openIssues: [{ key: 'PQ-1', summary: 'Gap 1', issueType: 'Bug', labels: [] }],
  });
  assert.equal(phantomPanicking.hpPercent, 23);
  assert.equal(phantomPanicking.bossProfile.archetype, 'phantom');
  assert.equal(phantomPanicking.bossProfile.damageStage, 'panicking');
  assert.equal(phantomPanicking.bossProfile.sprite, './sprites/phantom_panicking.png');

  // 1 open Quest (15 HP) + 1 verified Quest (15 dealt) -> 15/30 = 50% -> slime bruised
  const slimeResult = calculateBossStatus({
    verdicts: [],
    quests: [
      { issueKey: 'PQ-1', status: QUEST_STATUS.OPEN, steps: [] },
      { issueKey: 'PQ-2', status: QUEST_STATUS.VERIFIED, steps: [] },
    ],
    openIssues: [
      { key: 'PQ-1', summary: 'Quest 1', issueType: 'Task', labels: [] },
      { key: 'PQ-2', summary: 'Quest 2', issueType: 'Task', labels: [] },
    ],
  });
  assert.equal(slimeResult.hpPercent, 50);
  assert.equal(slimeResult.bossProfile.archetype, 'slime');
  assert.equal(slimeResult.bossProfile.damageStage, 'bruised');
  assert.equal(slimeResult.bossProfile.sprite, './sprites/slime_bruised.png');
});

test('buildVerdictCommentAdf toggles courtroom tone and includes clickable Confluence links', () => {
  const judgeAdf = buildVerdictCommentAdf({
    issueKey: 'PQ-7',
    verdict: VERDICTS.REAL_BUG,
    rationale: 'Spec requires 400 status on empty email.',
    citations: [
      {
        title: 'Auth Validation Spec',
        url: 'https://example.atlassian.net/wiki/spaces/ENG/pages/123',
        excerpt: 'Empty email returns HTTP 400.',
      },
    ],
    judgeTone: true,
  });

  assert.equal(judgeAdf.type, 'doc');
  assert.equal(judgeAdf.version, 1);
  const serializedJudge = JSON.stringify(judgeAdf);
  assert.match(serializedJudge, /Bug Court ruling on PQ-7:/);
  assert.match(serializedJudge, /https:\/\/example\.atlassian\.net\/wiki\/spaces\/ENG\/pages\/123/);

  const neutralAdf = buildVerdictCommentAdf({
    issueKey: 'PQ-7',
    verdict: VERDICTS.WORKING_AS_INTENDED,
    rationale: 'Matches spec.',
    citations: [],
    judgeTone: false,
  });
  const serializedNeutral = JSON.stringify(neutralAdf);
  assert.match(serializedNeutral, /\[PatchQuest Triage\]/);
  assert.doesNotMatch(serializedNeutral, /Bug Court ruling on/);
});

test('buildQuestVerifiedCommentAdf formats checklist steps and metadata', () => {
  const adf = buildQuestVerifiedCommentAdf({
    issueKey: 'PQ-7',
    verdict: VERDICTS.REAL_BUG,
    steps: [
      { id: '1', text: 'Reproduced error', done: true },
      { id: '2', text: 'Verified patch', done: true },
    ],
    verifiedBy: 'Seungwoo',
    verifiedAt: '2026-12-17T06:00:00.000Z',
  });

  const serialized = JSON.stringify(adf);
  assert.match(serialized, /Seungwoo/);
  assert.match(serialized, /\[x\]/);
  assert.match(serialized, /Verified patch/);
});

test('runQuickSpecJudge classifies Korean coupon policy spec as WORKING_AS_INTENDED', () => {
  const result = runQuickSpecJudge(
    { summary: '결제 시 쿠폰 중복 적용 오류', plainDescription: '' },
    {
      items: [
        {
          title: '결제 쿠폰 정책 스펙',
          url: 'https://example.atlassian.net/wiki/spaces/DEMO/pages/4194305',
          excerpt: '결제 시 할인 쿠폰은 중복 적용이 불가하며, 주문당 최대 1개만 적용되는 것이 의도된 정상 동작입니다.',
        },
      ],
    }
  );

  assert.equal(result.verdict, VERDICTS.WORKING_AS_INTENDED);
  assert.equal(result.citations.length, 1);
  assert.match(result.citations[0].url, /4194305/);
});

test('runQuickSpecJudge classifies hard crash matching spec as REAL_BUG and missing spec as DESIGN_GAP', () => {
  const realBug = runQuickSpecJudge(
    { summary: '결제 쿠폰 적용 시 500 크래시 발생', plainDescription: '' },
    {
      items: [
        {
          title: '결제 쿠폰 정책 스펙',
          url: 'https://example.atlassian.net/wiki/pages/1',
          excerpt: '쿠폰은 주문당 최대 1개만 적용됩니다.',
        },
      ],
    }
  );
  assert.equal(realBug.verdict, VERDICTS.REAL_BUG);

  const designGap = runQuickSpecJudge(
    { summary: '다크모드 전환 시 애니메이션 속도', plainDescription: '기준 없음' },
    { items: [] }
  );
  assert.equal(designGap.verdict, VERDICTS.DESIGN_GAP);
});

test('decodeHtmlEntities and filterRelevantSpecs strip unrelated Confluence demo pages', () => {
  assert.equal(
    decodeHtmlEntities('We won&#39;t break &quot;checkout&quot; &amp; we&#x27;ll fix it.'),
    'We won\'t break "checkout" & we\'ll fix it.'
  );

  const filtered = filterRelevantSpecs(
    [
      {
        id: '1',
        title: 'COVID 19 Update',
        excerpt: 'Use the OneSource Help Desk for travel updates.',
      },
      {
        id: '2',
        title: 'Dashloop Synchronization Architecture',
        excerpt: 'Real-time mobile and web data synchronization.',
      },
      {
        id: '3',
        title: '결제 쿠폰 정책 스펙',
        excerpt: '결제 시 할인 쿠폰은 중복 적용이 불가합니다.',
      },
    ],
    ['결제', '쿠폰', '적용', '할인'],
    5
  );

  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].title, '결제 쿠폰 정책 스펙');
});

test('isBugIssue detects English/Korean bug types and labels', () => {
  assert.equal(isBugIssue({ issueType: 'Bug', labels: [] }), true);
  assert.equal(isBugIssue({ issueType: '버그', labels: [] }), true);
  assert.equal(isBugIssue({ issueType: 'Task', labels: ['bug-triage'] }), true);
  assert.equal(isBugIssue({ issueType: 'Task', labels: ['docs'] }), false);
});

test('buildDraftSpecHtml and buildReleaseReportHtml escape HTML and include key sections', () => {
  const draft = buildDraftSpecHtml({
    issueKey: 'PD-9',
    summary: 'Timeout <script>alert(1)</script>',
    description: 'User sees blank screen',
    rationale: 'Missing retry policy',
  });
  assert.match(draft, /PD-9/);
  assert.match(draft, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(draft, /<script>/);
  assert.match(draft, /Open Design Questions/);

  const report = buildReleaseReportHtml({
    projectKey: 'PD',
    hpPercent: 0,
    bossPhase: 'DEFEATED',
    bossProfile: { name: 'Release Ready!' },
    counts: { realBugCount: 0, designGapCount: 0, openQuestCount: 0, untriagedBugCount: 0 },
    debuffs: [{ label: '✨ Ship with confidence!', detail: 'All clear.' }],
    threats: [],
    publishedAt: '2026-12-17T07:00:00.000Z',
  });
  assert.match(report, /READY — Ship with confidence!/);
  assert.match(report, /No active threats remaining\./);
});

test('mergeProjectSettings and custom overrides customize HP weights, boss copy, and comment prefixes', () => {
  const merged = mergeProjectSettings({
    judgePrefix: 'Release Tribunal for {issueKey}:',
    hpWeights: { realBug: 50, designGap: 10, quest: 999 }, // 999 clamped to 100
    bosses: {
      crash: {
        name: 'General Segfault',
        taunts: { enraged: 'All your pipelines belong to us.' },
      },
    },
  });

  assert.equal(merged.hpWeights.realBug, 50);
  assert.equal(merged.hpWeights.quest, 100);
  assert.equal(merged.bosses.crash.name, 'General Segfault');
  assert.equal(merged.bosses.crash.taunts.enraged, 'All your pipelines belong to us.');

  const bossResult = calculateBossStatus({
    verdicts: [{ issueKey: 'PD-1', verdict: VERDICTS.REAL_BUG }],
    quests: [],
    openIssues: [{ key: 'PD-1', summary: 'Crash', issueType: 'Bug', labels: [] }],
    settings: merged,
  });
  assert.equal(bossResult.currentHp, 50);
  assert.equal(bossResult.bossProfile.name, 'General Segfault');
  assert.equal(bossResult.bossProfile.taunt, 'All your pipelines belong to us.');

  const customComment = buildVerdictCommentAdf({
    issueKey: 'PD-1',
    verdict: VERDICTS.REAL_BUG,
    rationale: 'Violates auth spec.',
    judgeTone: true,
    settings: merged,
  });
  assert.match(JSON.stringify(customComment), /Release Tribunal for PD-1:/);
});

test('v4 radar fields preserve Confluence space settings, specCoveragePercent, and inline threat metadata', () => {
  const withSpace = mergeProjectSettings({
    confluenceSpaceKey: '  PQTEAM  ',
    confluenceSpaceId: ' 987654 ',
  });
  assert.equal(withSpace.confluenceSpaceKey, 'PQTEAM');
  assert.equal(withSpace.confluenceSpaceId, '987654');

  const radar = calculateBossStatus({
    verdicts: [
      {
        issueKey: 'PD-10',
        verdict: VERDICTS.REAL_BUG,
        rationale: 'Violates checkout spec.',
        autoJudged: true,
        citations: [{ title: 'Checkout Spec', url: 'https://example.atlassian.net/wiki/1' }],
      },
      {
        issueKey: 'PD-11',
        verdict: VERDICTS.DESIGN_GAP,
        rationale: 'No matching spec found.',
        autoJudged: false,
        citations: [],
      },
    ],
    quests: [
      {
        issueKey: 'PD-10',
        status: QUEST_STATUS.OPEN,
        steps: [
          { id: 's1', text: 'Reproduce 500 error', done: true },
          { id: 's2', text: 'Verify patch fix', done: false },
        ],
      },
    ],
    openIssues: [
      { key: 'PD-10', summary: 'Coupon crash', issueType: 'Bug', labels: [] },
      { key: 'PD-11', summary: 'Missing retry policy', issueType: 'Bug', labels: [] },
    ],
  });

  assert.equal(radar.counts.specCoveragePercent, 50);
  const pd10 = radar.threats.find((t) => t.issueKey === 'PD-10');
  assert.ok(pd10);
  assert.equal(pd10.autoJudged, true);
  assert.equal(pd10.citations.length, 1);
  assert.equal(pd10.questSteps.length, 2);
  assert.equal(pd10.rationale, 'Violates checkout spec.');
});

test('calculateLeaderboard ranks contributors by damage dealt, deduplicates quests, and filters cycles', () => {
  const cycleStart = '2026-12-17T05:00:00.000Z';
  const settings = mergeProjectSettings({
    hpWeights: { realBug: 25, designGap: 15, quest: 15 },
  });

  const board = calculateLeaderboard({
    quests: [
      {
        issueKey: 'PD-1',
        status: QUEST_STATUS.VERIFIED,
        verifiedBy: 'Alice',
        verifiedAt: '2026-12-17T06:00:00.000Z',
      },
      {
        issueKey: 'PD-OLD',
        status: QUEST_STATUS.VERIFIED,
        verifiedBy: 'OldUser',
        verifiedAt: '2026-12-16T23:00:00.000Z',
      },
    ],
    battleLog: [
      // Should NOT double count PD-1 quest damage against Alice
      {
        type: 'QUEST_VERIFIED',
        actor: 'Alice',
        issueKey: 'PD-1',
        timestamp: '2026-12-17T06:00:00.000Z',
      },
      {
        type: 'ISSUE_RESOLVED',
        actor: 'Bob',
        damage: 25,
        issueKey: 'PD-2',
        timestamp: '2026-12-17T06:10:00.000Z',
      },
      {
        type: 'SPEC_DRAFT',
        actor: 'Bob',
        issueKey: 'PD-3',
        timestamp: '2026-12-17T06:20:00.000Z',
      },
      {
        type: 'VERDICT',
        actor: 'Alice',
        issueKey: 'PD-4',
        timestamp: '2026-12-17T06:30:00.000Z',
      },
      // Should ignore Auto-Triage noise
      {
        type: 'AUTO_VERDICT',
        actor: 'Auto-Triage',
        issueKey: 'PD-5',
        timestamp: '2026-12-17T06:40:00.000Z',
      },
    ],
    cycleStartedAt: cycleStart,
    settings,
  });

  assert.equal(board.length, 2);
  assert.equal(board[0].name, 'Bob');
  assert.equal(board[0].rank, 1);
  assert.equal(board[0].damageDealt, 25);
  assert.equal(board[0].issuesResolved, 1);
  assert.equal(board[0].specsDrafted, 1);
  assert.equal(board[0].sharePercent, 100);

  assert.equal(board[1].name, 'Alice');
  assert.equal(board[1].rank, 2);
  assert.equal(board[1].damageDealt, 15);
  assert.equal(board[1].questsVerified, 1);
  assert.equal(board[1].verdictsRuled, 1);
  assert.equal(board[1].sharePercent, 60);
});

test('5-boss roster pins bossMode, triggers Captain One-Star on critical priority, and VP on high load', () => {
  const custom = mergeProjectSettings({
    bossMode: 'vp',
    bosses: {
      vp: {
        taunts: { panicking: 'Canceling all status meetings right now!' },
      },
      customer: {
        name: 'VIP Reviewer',
      },
    },
  });
  assert.equal(custom.bossMode, 'vp');
  assert.equal(custom.bosses.vp.taunts.panicking, 'Canceling all status meetings right now!');
  assert.equal(custom.bosses.customer.name, 'VIP Reviewer');

  const pinned = calculateBossStatus({
    verdicts: [{ issueKey: 'PD-1', verdict: VERDICTS.REAL_BUG }],
    quests: [],
    openIssues: [{ key: 'PD-1', summary: 'Normal bug', priority: 'Medium', issueType: 'Bug', labels: [] }],
    settings: custom,
  });
  assert.equal(pinned.bossProfile.archetype, 'vp');

  const critical = calculateBossStatus({
    verdicts: [{ issueKey: 'PD-2', verdict: VERDICTS.REAL_BUG }],
    quests: [],
    openIssues: [{ key: 'PD-2', summary: 'Prod blocker', priority: 'Highest', issueType: 'Bug', labels: [] }],
    settings: { bossMode: 'auto' },
  });
  assert.equal(critical.bossProfile.archetype, 'customer');

  const overloaded = calculateBossStatus({
    verdicts: [{ issueKey: 'PD-5', verdict: VERDICTS.REAL_BUG }],
    quests: [],
    openIssues: [
      { key: 'PD-3', summary: 'Bug 1', priority: 'Medium', issueType: 'Bug', labels: [] },
      { key: 'PD-4', summary: 'Bug 2', priority: 'Medium', issueType: 'Bug', labels: [] },
      { key: 'PD-5', summary: 'Bug 3', priority: 'Medium', issueType: 'Bug', labels: [] },
    ],
    settings: { bossMode: 'auto' },
  });
  assert.equal(overloaded.bossProfile.archetype, 'vp');
});

test('buildReleaseReportHtml uses custom project hpWeights and shipReadyBanner', () => {
  const customSettings = mergeProjectSettings({
    shipReadyBanner: 'Cleared for Friday Release!',
    hpWeights: { realBug: 40, designGap: 20, quest: 10 },
  });

  const html = buildReleaseReportHtml({
    projectKey: 'PD',
    hpPercent: 0,
    bossPhase: 'DEFEATED',
    bossProfile: { name: 'Release Ready' },
    counts: { realBugCount: 0, designGapCount: 0, openQuestCount: 0, untriagedBugCount: 0 },
    debuffs: [],
    threats: [],
    publishedAt: '2026-12-17T08:00:00.000Z',
    settings: customSettings,
  });

  assert.match(html, /READY — Cleared for Friday Release!/);
  assert.match(html, /Open Real Bugs \(-40 HP each\)/);
  assert.match(html, /Open Design Gaps \(-20 HP each\)/);
  assert.match(html, /Remaining QA Quests \(-10 HP each\)/);
});

test('untriaged bugs block victory at zero HP and respect boss selection', () => {
  const openIssues = [{ key: 'PQ-1', issueType: 'Bug', priority: 'Highest' }];
  const radar = calculateBossStatus({ openIssues });
  assert.equal(radar.hpPercent, 0);
  assert.equal(radar.shipReady, false);
  assert.equal(radar.shipGate, 'BLOCKED');
  assert.equal(radar.bossPhase, 'UNTRIAGED');
  assert.equal(radar.statusBanner, 'Untriaged bugs detected. Run Bug Court before shipping.');
  assert.equal(radar.bossProfile.archetype, 'customer');
  assert.equal(radar.bossProfile.damageStage, 'enraged');

  const pinned = calculateBossStatus({ openIssues, settings: { bossMode: 'slime' } });
  assert.equal(pinned.bossProfile.archetype, 'slime');
  const two = calculateBossStatus({ openIssues: [...openIssues, { key: 'PQ-2', issueType: 'Bug' }] });
  assert.equal(two.bossProfile.archetype, 'vp');
});

test('unfinished quests remain visible after issue closure within the current cycle', () => {
  const steps = [{ done: true }, { done: false }];
  const radar = calculateBossStatus({
    cycleStartedAt: '2026-12-17',
    openIssues: [],
    quests: [
      { issueKey: 'PQ-1', status: QUEST_STATUS.OPEN, createdAt: '2026-12-17', steps },
      { issueKey: 'PQ-2', status: QUEST_STATUS.OPEN, createdAt: '2026-12-16' },
    ],
  });
  assert.equal(radar.counts.openQuestCount, 1);
  assert.equal(radar.shipReady, false);
  assert.equal(radar.threats.length, 1);
  assert.equal(radar.threats[0].issueKey, 'PQ-1');
  assert.equal(radar.threats[0].questStatus, QUEST_STATUS.OPEN);
  assert.deepEqual(radar.threats[0].questSteps, steps);
  assert.equal(radar.threats[0].questProgress, '1/2');
});

test('closed issues retain current-cycle verified quests without blocking shipment', () => {
  const radar = calculateBossStatus({
    cycleStartedAt: '2026-12-17',
    quests: [
      { issueKey: 'PQ-1', status: QUEST_STATUS.VERIFIED, verifiedAt: '2026-12-17' },
      { issueKey: 'PQ-2', status: QUEST_STATUS.VERIFIED, verifiedAt: '2026-12-16' },
    ],
  });
  assert.equal(radar.counts.verifiedQuestCount, 1);
  assert.equal(radar.shipReady, true);
  assert.equal(radar.shipGate, 'READY');
  assert.deepEqual(radar.threats, []);
});

test('resolved verdicts retain damage without logs and zero damage has zero share', () => {
  const resolvedAt = '2026-12-17';
  const board = calculateLeaderboard({
    verdicts: [
      { issueKey: 'PQ-1', resolvedAt, resolvedBy: 'Alice', resolvedDamage: 42, verdict: VERDICTS.REAL_BUG },
      { issueKey: 'PQ-2', resolvedAt, resolvedBy: 'Bob', verdict: VERDICTS.WORKING_AS_INTENDED },
    ],
  });
  assert.equal(board[0].name, 'Alice');
  assert.equal(board[0].issuesResolved, 1);
  assert.equal(board[0].damageDealt, 42);
  assert.equal(board[1].sharePercent, 0);
  const zero = calculateLeaderboard({ battleLog: [{ type: 'VERDICT', actor: 'Bob' }] });
  assert.equal(zero[0].sharePercent, 0);
});

test('resolved verdicts use configured weights and supersede duplicate logs', () => {
  const resolved = { issueKey: 'PQ-1', resolvedBy: 'Alice', verdict: VERDICTS.DESIGN_GAP };
  const board = calculateLeaderboard({
    cycleStartedAt: '2026-12-17',
    settings: { hpWeights: { designGap: 22 } },
    verdicts: [
      { ...resolved, resolvedAt: '2026-12-17' },
      { ...resolved, issueKey: 'PQ-2', resolvedAt: '2026-12-16' },
    ],
    battleLog: [{ type: 'ISSUE_RESOLVED', issueKey: 'PQ-1', actor: 'Alice', damage: 20 }],
  });
  assert.equal(board[0].issuesResolved, 1);
  assert.equal(board[0].damageDealt, 22);
});

test('quick scan propagates empty search warnings without a verdict', () => {
  const warning = 'Confluence unavailable';
  assert.deepEqual(runQuickSpecJudge({ summary: 'Checkout crash' }, { items: [], warning }), {
    verdict: null, searchError: true, warning, rationale: warning,
    citations: [], suggestedSteps: [], source: 'quick-scan',
  });
});

test('quick scan treats policy violations as bugs even with documented limits', () => {
  const items = [{ title: 'Checkout 쿠폰 정책', excerpt: 'At most one coupon policy. 최대 한 장.' }];
  for (const summary of ['Checkout accepts two coupons', '쿠폰 두 장 중복 적용됨']) {
    assert.equal(runQuickSpecJudge({ summary }, { items }).verdict, VERDICTS.REAL_BUG);
  }
});

test('quick scan excludes drafts and only uses intent from the best matching spec', () => {
  const issue = { summary: 'Checkout cannot apply coupons' };
  const draft = { title: '[Spec Draft] Checkout cannot apply coupons', excerpt: 'Expected by policy' };
  const weak = { title: 'Checkout policy' };
  const best = { title: 'Apply coupons at checkout' };
  const draftOnly = runQuickSpecJudge(issue, { items: [draft] });
  assert.notEqual(draftOnly.verdict, VERDICTS.WORKING_AS_INTENDED);
  assert.deepEqual(draftOnly.citations, []);
  const result = runQuickSpecJudge(issue, { items: [draft, weak, best] });
  assert.equal(result.verdict, VERDICTS.REAL_BUG);
  assert.equal(result.citations[0].title, best.title);
  assert.match(result.rationale, /Apply coupons at checkout/);
  const items = [draft, weak, { ...best, excerpt: 'At most one coupon' }];
  assert.equal(runQuickSpecJudge(issue, { items }).verdict, VERDICTS.WORKING_AS_INTENDED);
  assert.notEqual(runQuickSpecJudge({ summary: 'Checkout coupons' }, { items }).verdict,
    VERDICTS.WORKING_AS_INTENDED);
});

test('filterRelevantSpecs and isGeneratedPatchQuestPage exclude PatchQuest Release Reports', () => {
  assert.equal(
    isGeneratedPatchQuestPage('[PatchQuest Release Report] PD — ENRAGED (100% HP)', 'Summary'),
    true
  );
  assert.equal(
    isGeneratedPatchQuestPage('Weekly Summary', 'PatchQuest Release Readiness Sign-Off for PD'),
    true
  );
  assert.equal(
    isGeneratedPatchQuestPage('[Spec Draft] Ramen Hunger System', 'Problem Statement'),
    false
  );

  const filtered = filterRelevantSpecs(
    [
      {
        id: '10',
        title: '[PatchQuest Release Report] PD — ENRAGED (100% HP)',
        excerpt: '게임 접속 후 라면을 먹으면 500에러 발생 PatchQuest Release Readiness Sign-Off',
      },
      {
        id: '11',
        title: 'Ramen Consumable Spec',
        excerpt: 'Eating ramen restores 25 stamina when the player is online.',
      },
    ],
    ['라면', 'ramen', '500', '에러'],
    5
  );
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, '11');
});

test('buildExcerptSnippet snaps to word boundary after leading ellipsis', () => {
  const text =
    'Every morning engineers review incoming tickets and check the Bug Court Verdict rules before deploying checkout patches.';
  const snippet = buildExcerptSnippet(text, ['verdict'], 80);
  assert.match(snippet, /^\.\.\.(?!ourt )/);
  assert.match(snippet, /^\.\.\.[A-Za-z]/);
  assert.doesNotMatch(snippet, /^\.\.\.ourt/);
});
