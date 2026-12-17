export const VERDICTS = {
  REAL_BUG: 'REAL_BUG',
  WORKING_AS_INTENDED: 'WORKING_AS_INTENDED',
  DESIGN_GAP: 'DESIGN_GAP',
};

export const VALID_VERDICT_SET = new Set(Object.values(VERDICTS));

export const VERDICT_META = {
  [VERDICTS.REAL_BUG]: {
    label: 'Real Bug',
    koLabel: 'Real Bug (Spec Violation)',
    appearance: 'removed',
    hpWeight: 25,
    courtTitle: 'GUILTY: Confirmed Real Bug (REAL_BUG)',
  },
  [VERDICTS.WORKING_AS_INTENDED]: {
    label: 'Working as Intended',
    koLabel: 'Working as Intended (Matches Spec)',
    appearance: 'success',
    hpWeight: 0,
    courtTitle: 'NOT GUILTY: Working as Intended (WORKING_AS_INTENDED)',
  },
  [VERDICTS.DESIGN_GAP]: {
    label: 'Design Gap',
    koLabel: 'Design Gap (Missing Spec)',
    appearance: 'new',
    hpWeight: 15,
    courtTitle: 'MISTRIAL: Missing or Ambiguous Spec (DESIGN_GAP)',
  },
};

export const QUEST_STATUS = {
  OPEN: 'OPEN',
  VERIFIED: 'VERIFIED',
};

export const QUEST_HP_WEIGHT = 15;

export const DEFAULT_QUEST_STEPS = {
  [VERDICTS.REAL_BUG]: [
    'Reproduce the reported failure before applying the fix',
    'Verify the fix resolves the issue under the exact spec conditions',
    'Run a quick regression check on adjacent user flows',
  ],
  [VERDICTS.DESIGN_GAP]: [
    'Confirm the intended edge-case behavior with Product / Design',
    'Update the Confluence specification page with the agreed rule',
    'Verify implementation and QA checks match the updated spec',
  ],
};

export const BOSS_ARCHETYPES = {
  crash: {
    archetype: 'crash',
    name: 'Sir Crash-a-Lot',
    subtitle: 'Overlord of Unhandled Exceptions',
    sprites: {
      enraged: './sprites/crash_enraged.png',
      bruised: './sprites/crash_bruised.png',
      panicking: './sprites/crash_panicking.png',
    },
    taunts: {
      enraged: 'Ship this build? Go ahead. Watch production burst into flames.',
      bruised: 'Who added unit tests? My glasses are cracked already.',
      panicking: 'Put away that hotfix. I surrender. Just stop fixing things.',
    },
  },
  phantom: {
    archetype: 'phantom',
    name: 'The Spec-Drift Phantom',
    subtitle: 'Haunter of Undocumented Edge Cases',
    sprites: {
      enraged: './sprites/phantom_enraged.png',
      bruised: './sprites/phantom_bruised.png',
      panicking: './sprites/phantom_panicking.png',
    },
    taunts: {
      enraged: 'Nobody updated Confluence since Q2. Every edge case is mine.',
      bruised: 'Stop tagging product managers. Sticky notes are everywhere.',
      panicking: 'Wait, someone actually wrote down the spec? I am fading out.',
    },
  },
  slime: {
    archetype: 'slime',
    name: 'Lord Snooze-Slime',
    subtitle: 'Devourer of Unverified QA Checklists',
    sprites: {
      enraged: './sprites/slime_enraged.png',
      bruised: './sprites/slime_bruised.png',
      panicking: './sprites/slime_panicking.png',
    },
    taunts: {
      enraged: 'Looks fine on my machine. Why verify all those QA quests?',
      bruised: 'Stop poking me with verified checkboxes. That stings.',
      panicking: 'Too much QA discipline. I am melting into a puddle.',
    },
  },
  vp: {
    archetype: 'vp',
    name: 'The Micromanaging VP',
    subtitle: "Chief 'Just Checking In' Officer",
    sprites: {
      enraged: './sprites/vp_enraged.png',
      bruised: './sprites/vp_bruised.png',
      panicking: './sprites/vp_panicking.png',
    },
    taunts: {
      enraged: 'Are we green yet? I scheduled a 9 PM sync to watch your sprint board.',
      bruised: 'Oh—tickets are actually closing? I might cancel tomorrow standup.',
      panicking: 'Look at that burndown! Double thumbs up—canceling all status meetings!',
    },
  },
  customer: {
    archetype: 'customer',
    name: 'Captain One-Star',
    subtitle: 'VIP Escalation Ticket Holder',
    sprites: {
      enraged: './sprites/customer_enraged.png',
      bruised: './sprites/customer_bruised.png',
      panicking: './sprites/customer_panicking.png',
    },
    taunts: {
      enraged: 'My 1-star review is already drafted in all caps. Fix checkout now!',
      bruised: 'Wait... you patched the crash? Fine, bumping my draft up to 3 stars.',
      panicking: 'Smooth as butter! Changing my review to 5 stars—keep shipping!',
    },
  },
  victory: {
    archetype: 'victory',
    name: 'Release Ready',
    subtitle: 'All Bugs Triaged & Quests Cleared',
    sprites: {
      defeated: './sprites/victory_ship.png',
    },
    taunts: {
      defeated: 'Patch Boss defeated. 0% HP remaining. Ready to ship.',
    },
  },
};

export const VALID_BOSS_MODES = ['auto', 'crash', 'phantom', 'slime', 'vp', 'customer'];

export const DEFAULT_PROJECT_SETTINGS = {
  judgePrefix: 'Bug Court ruling on {issueKey}:',
  neutralPrefix: 'Triage note for {issueKey}:',
  shipReadyBanner: 'Ready to ship.',
  confluenceSpaceKey: '',
  confluenceSpaceId: '',
  bossMode: 'auto',
  hpWeights: {
    realBug: 25,
    designGap: 15,
    quest: 15,
  },
  bosses: {
    crash: {
      name: BOSS_ARCHETYPES.crash.name,
      subtitle: BOSS_ARCHETYPES.crash.subtitle,
      taunts: { ...BOSS_ARCHETYPES.crash.taunts },
    },
    phantom: {
      name: BOSS_ARCHETYPES.phantom.name,
      subtitle: BOSS_ARCHETYPES.phantom.subtitle,
      taunts: { ...BOSS_ARCHETYPES.phantom.taunts },
    },
    slime: {
      name: BOSS_ARCHETYPES.slime.name,
      subtitle: BOSS_ARCHETYPES.slime.subtitle,
      taunts: { ...BOSS_ARCHETYPES.slime.taunts },
    },
    vp: {
      name: BOSS_ARCHETYPES.vp.name,
      subtitle: BOSS_ARCHETYPES.vp.subtitle,
      taunts: { ...BOSS_ARCHETYPES.vp.taunts },
    },
    customer: {
      name: BOSS_ARCHETYPES.customer.name,
      subtitle: BOSS_ARCHETYPES.customer.subtitle,
      taunts: { ...BOSS_ARCHETYPES.customer.taunts },
    },
    victory: {
      name: BOSS_ARCHETYPES.victory.name,
      subtitle: BOSS_ARCHETYPES.victory.subtitle,
      taunts: { ...BOSS_ARCHETYPES.victory.taunts },
    },
  },
};

function clampWeight(value, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(5, Math.min(100, Math.round(num)));
}

function cleanString(value, fallback, maxLen = 200) {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

export function mergeProjectSettings(custom) {
  const src = custom && typeof custom === 'object' ? custom : {};
  const srcWeights = src.hpWeights && typeof src.hpWeights === 'object' ? src.hpWeights : {};
  const srcBosses = src.bosses && typeof src.bosses === 'object' ? src.bosses : {};

  const mergedBosses = {};
  for (const [key, def] of Object.entries(DEFAULT_PROJECT_SETTINGS.bosses)) {
    const customBoss = srcBosses[key] && typeof srcBosses[key] === 'object' ? srcBosses[key] : {};
    const customTaunts =
      customBoss.taunts && typeof customBoss.taunts === 'object' ? customBoss.taunts : {};

    const mergedTaunts = {};
    for (const [stage, defTaunt] of Object.entries(def.taunts)) {
      mergedTaunts[stage] = cleanString(customTaunts[stage], defTaunt, 220);
    }

    mergedBosses[key] = {
      name: cleanString(customBoss.name, def.name, 60),
      subtitle: cleanString(customBoss.subtitle, def.subtitle, 100),
      taunts: mergedTaunts,
    };
  }

  return {
    judgePrefix: cleanString(src.judgePrefix, DEFAULT_PROJECT_SETTINGS.judgePrefix, 180),
    neutralPrefix: cleanString(src.neutralPrefix, DEFAULT_PROJECT_SETTINGS.neutralPrefix, 180),
    shipReadyBanner: cleanString(
      src.shipReadyBanner,
      DEFAULT_PROJECT_SETTINGS.shipReadyBanner,
      160
    ),
    confluenceSpaceKey:
      typeof src.confluenceSpaceKey === 'string'
        ? src.confluenceSpaceKey.trim().slice(0, 64)
        : '',
    confluenceSpaceId:
      typeof src.confluenceSpaceId === 'string'
        ? src.confluenceSpaceId.trim().slice(0, 64)
        : '',
    bossMode: VALID_BOSS_MODES.includes(src.bossMode) ? src.bossMode : 'auto',
    hpWeights: {
      realBug: clampWeight(srcWeights.realBug, DEFAULT_PROJECT_SETTINGS.hpWeights.realBug),
      designGap: clampWeight(srcWeights.designGap, DEFAULT_PROJECT_SETTINGS.hpWeights.designGap),
      quest: clampWeight(srcWeights.quest, DEFAULT_PROJECT_SETTINGS.hpWeights.quest),
    },
    bosses: mergedBosses,
  };
}

export function normalizeVerdict(rawVerdict) {
  if (!rawVerdict || typeof rawVerdict !== 'string') {
    return null;
  }
  const normalized = rawVerdict.trim().toUpperCase().replace(/[\s-]+/g, '_');
  return VALID_VERDICT_SET.has(normalized) ? normalized : null;
}
