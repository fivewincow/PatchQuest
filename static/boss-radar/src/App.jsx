import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invoke, router } from '@forge/bridge';
import {
  BOSS_ARCHETYPES,
  DEFAULT_PROJECT_SETTINGS,
  QUEST_STATUS,
  VERDICTS,
} from '../../../src/shared/constants.js';
import {
  AwardIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  ClockIcon,
  CloseIcon,
  CopyIcon,
  DocumentIcon,
  ExternalIcon,
  PixelRank1Icon,
  PixelRank2Icon,
  PixelRank3Icon,
  PlayIcon,
  PlusIcon,
  RefreshIcon,
  ResetIcon,
  SearchIcon,
  ShieldIcon,
  SlidersIcon,
  SpinnerIcon,
} from './Icons.jsx';

const PREVIEW_ARCHETYPES = [
  { key: 'crash', label: 'Sir Crash-a-Lot' },
  { key: 'phantom', label: 'Spec-Drift Phantom' },
  { key: 'slime', label: 'Snooze-Slime' },
  { key: 'vp', label: 'Micromanaging VP' },
  { key: 'customer', label: 'Captain One-Star' },
];

function getPreviewStages(archetype) {
  const friendly = archetype === 'vp' || archetype === 'customer';
  return [
    { key: 'enraged', label: 'Enraged (85%)', hp: 85, phase: 'ENRAGED' },
    { key: 'bruised', label: friendly ? 'Warming Up (50%)' : 'Bruised (50%)', hp: 50, phase: 'ACTIVE' },
    { key: 'panicking', label: friendly ? 'Pleased (20%)' : 'Panicking (20%)', hp: 20, phase: 'WEAKENED' },
    { key: 'defeated', label: 'KO (0%)', hp: 0, phase: 'DEFEATED' },
  ];
}

const LOG_TAG_LABELS = {
  VERDICT: 'VERDICT',
  AUTO_VERDICT: 'AUTO',
  QUEST_CREATED: 'QUEST',
  QUEST_VERIFIED: 'VERIFIED',
  ISSUE_RESOLVED: 'RESOLVED',
  SPEC_DRAFT: 'DRAFT',
  REPORT_PUBLISHED: 'REPORT',
  CYCLE_RESET: 'RESET',
};

const PRIORITY_RANK = {
  Highest: 5,
  Critical: 5,
  Blocker: 5,
  High: 4,
  Medium: 3,
  Low: 2,
  Lowest: 1,
};

const FILTERS = [
  { key: 'ALL', label: 'All' },
  { key: VERDICTS.REAL_BUG, label: 'Real Bugs' },
  { key: VERDICTS.DESIGN_GAP, label: 'Design Gaps' },
  { key: 'OPEN_QUEST', label: 'Open Quests' },
  { key: 'UNTRIAGED', label: 'Untriaged' },
];

function getHpColor(hpPercent) {
  if (hpPercent === 0) return '#00875a';
  if (hpPercent >= 70) return '#de350b';
  if (hpPercent >= 35) return '#ff8b00';
  return '#ffab00';
}

function getPhaseClass(phase) {
  switch (phase) {
    case 'ENRAGED':
      return 'pq-phase-enraged';
    case 'ACTIVE':
      return 'pq-phase-active';
    case 'WEAKENED':
      return 'pq-phase-weakened';
    case 'UNTRIAGED':
      return 'pq-phase-untriaged';
    default:
      return 'pq-phase-defeated';
  }
}

function getDebuffClass(appearance) {
  switch (appearance) {
    case 'removed':
      return 'pq-debuff-removed';
    case 'new':
      return 'pq-debuff-new';
    case 'moved':
      return 'pq-debuff-moved';
    case 'success':
      return 'pq-debuff-success';
    default:
      return '';
  }
}

function renderVerdictBadge(verdict) {
  if (verdict === VERDICTS.REAL_BUG) {
    return <span className="pq-lozenge pq-loz-real-bug">Real Bug</span>;
  }
  if (verdict === VERDICTS.DESIGN_GAP) {
    return <span className="pq-lozenge pq-loz-design-gap">Design Gap</span>;
  }
  if (verdict === VERDICTS.WORKING_AS_INTENDED) {
    return <span className="pq-lozenge pq-loz-intended">Working as Intended</span>;
  }
  return <span className="pq-lozenge pq-loz-default">Untriaged</span>;
}

function renderQuestBadge(questStatus, questProgress) {
  if (questStatus === QUEST_STATUS.VERIFIED) {
    return <span className="pq-lozenge pq-loz-verified">{`VERIFIED (${questProgress})`}</span>;
  }
  if (questStatus === QUEST_STATUS.OPEN) {
    return <span className="pq-lozenge pq-loz-open">{`OPEN (${questProgress})`}</span>;
  }
  return <span className="pq-lozenge pq-loz-default">None</span>;
}

export default function App() {
  const [radar, setRadar] = useState(null);
  const [loading, setLoading] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [resettingCycle, setResettingCycle] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [copied, setCopied] = useState(false);
  const [reportPage, setReportPage] = useState(null);
  const [draftSpecNotice, setDraftSpecNotice] = useState(null);
  const [settingsNotice, setSettingsNotice] = useState(null);
  const [damagePopup, setDamagePopup] = useState(null);
  const [error, setError] = useState(null);
  const [activeFilter, setActiveFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('WEIGHT');
  const [previewState, setPreviewState] = useState(null);
  const [customizerOpen, setCustomizerOpen] = useState(false);
  const [customTab, setCustomTab] = useState('copy'); // 'copy' | 'preview'
  const [selectedBossEdit, setSelectedBossEdit] = useState('crash');
  const [draftSettings, setDraftSettings] = useState(DEFAULT_PROJECT_SETTINGS);
  const [expandedIssue, setExpandedIssue] = useState(null);
  const [rowBusy, setRowBusy] = useState({});
  const [triagingAll, setTriagingAll] = useState(false);
  const [newStepTextByIssue, setNewStepTextByIssue] = useState({});
  const customizerOpenRef = useRef(customizerOpen);

  useEffect(() => {
    customizerOpenRef.current = customizerOpen;
  }, [customizerOpen]);

  const closeCustomizer = useCallback(() => {
    setCustomizerOpen(false);
    setPreviewState(null);
  }, []);

  const recordDamageBaseline = useCallback((projectKey, dealtDamage) => {
    try {
      window.localStorage.setItem(
        `patchquest_last_dealt_${projectKey}`,
        String(Number(dealtDamage) || 0)
      );
    } catch {
      // Ignore storage errors
    }
  }, []);

  const triggerDamageFeedback = useCallback((projectKey, newDealtDamage, isShipReady) => {
    try {
      const storageKey = `patchquest_last_dealt_${projectKey}`;
      const prevRaw = window.localStorage.getItem(storageKey);
      const nextDealt = Number(newDealtDamage) || 0;
      window.localStorage.setItem(storageKey, String(nextDealt));
      if (prevRaw !== null) {
        const prevDealt = Number(prevRaw);
        if (Number.isFinite(prevDealt) && nextDealt > prevDealt) {
          setDamagePopup({ delta: nextDealt - prevDealt, ko: Boolean(isShipReady) });
          window.setTimeout(() => setDamagePopup(null), 1700);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const syncRadarData = useCallback((data, { forceSettingsSync = false } = {}) => {
    setRadar(data);
    if (data?.settings && (!customizerOpenRef.current || forceSettingsSync)) {
      setDraftSettings(data.settings);
    }
  }, []);

  const loadRadar = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await invoke('getBossRadar');
      syncRadarData(data);
      recordDamageBaseline(data.projectKey, data.dealtDamage);
    } catch (err) {
      setError(err?.message || 'Failed to load Patch Boss Radar data.');
    } finally {
      setLoading(false);
    }
  }, [syncRadarData, recordDamageBaseline]);

  useEffect(() => {
    loadRadar();
  }, [loadRadar]);

  useEffect(() => {
    Object.values(BOSS_ARCHETYPES).forEach((arch) => {
      Object.values(arch.sprites || {}).forEach((src) => {
        const img = new Image();
        img.src = src;
      });
    });
  }, []);

  useEffect(() => {
    if (!customizerOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        closeCustomizer();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [customizerOpen, closeCustomizer]);

  const openExternalOrJira = (url) => {
    if (!url) return;
    if (router?.open) {
      router.open(url).catch(() => {
        // Respect user cancellation or blocked navigation inside Jira host
      });
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const openIssue = (issueKey) => openExternalOrJira(`/browse/${issueKey}`);

  const handlePublishReport = async () => {
    setPublishing(true);
    setError(null);
    setReportPage(null);
    try {
      const res = await invoke('publishReleaseReport', { projectKey: radar?.projectKey });
      setReportPage(res?.page || null);
      if (res?.radar) {
        syncRadarData(res.radar);
      }
    } catch (err) {
      setError(err?.message || 'Failed to publish release report to Confluence.');
    } finally {
      setPublishing(false);
    }
  };

  const handleResetCycle = async () => {
    setResettingCycle(true);
    setError(null);
    setDamagePopup(null);
    try {
      const data = await invoke('resetPatchCycle', { projectKey: radar?.projectKey });
      syncRadarData(data);
      recordDamageBaseline(data.projectKey, data.dealtDamage);
    } catch (err) {
      setError(err?.message || 'Failed to start a new patch cycle.');
    } finally {
      setResettingCycle(false);
    }
  };

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    setError(null);
    setSettingsNotice(null);
    try {
      const data = await invoke('saveProjectSettings', {
        projectKey: radar?.projectKey,
        settings: draftSettings,
      });
      syncRadarData(data, { forceSettingsSync: true });
      recordDamageBaseline(data.projectKey, data.dealtDamage);
      setCustomizerOpen(false);
      setSettingsNotice('Custom settings saved for this project.');
    } catch (err) {
      setError(err?.message || 'Failed to save custom settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleResetSettings = async () => {
    setSavingSettings(true);
    setError(null);
    setSettingsNotice(null);
    try {
      const data = await invoke('resetProjectSettings', { projectKey: radar?.projectKey });
      syncRadarData(data, { forceSettingsSync: true });
      recordDamageBaseline(data.projectKey, data.dealtDamage);
      setSettingsNotice('Reset project settings to defaults.');
    } catch (err) {
      setError(err?.message || 'Failed to reset custom settings.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCopySummary = async () => {
    if (!radar) return;
    const c = radar.counts || {};
    const isShipReady = Boolean(radar.shipReady ?? (radar.hpPercent === 0 && (c.untriagedBugCount ?? 0) === 0));
    const gate = isShipReady ? 'READY' : `BLOCKED (${radar.bossPhase})`;
    const lines = [
      `## PatchQuest Release Radar — ${radar.projectKey}`,
      `- Ship Gate: ${gate}`,
      `- Patch Boss: ${radar.bossProfile?.name} (HP ${radar.hpPercent}%)`,
      `- Real Bugs: ${c.realBugCount ?? 0} | Design Gaps: ${c.designGapCount ?? 0} | Open Quests: ${c.openQuestCount ?? 0} | Untriaged: ${c.untriagedBugCount ?? 0}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard access unavailable in this frame.');
    }
  };

  const runRowMutation = async (issueKey, resolverName, payload = {}) => {
    setRowBusy((prev) => ({ ...prev, [issueKey]: true }));
    setError(null);
    try {
      const data = await invoke(resolverName, {
        projectKey: radar?.projectKey,
        issueKey,
        ...payload,
      });
      syncRadarData(data);
      triggerDamageFeedback(
        data.projectKey,
        data.dealtDamage,
        Boolean(data.shipReady ?? (data.hpPercent === 0 && (data.counts?.untriagedBugCount ?? 0) === 0))
      );
    } catch (err) {
      setError(err?.message || `Action failed for ${issueKey}.`);
    } finally {
      setRowBusy((prev) => ({ ...prev, [issueKey]: false }));
    }
  };

  const handleTriageAll = async () => {
    setTriagingAll(true);
    setError(null);
    try {
      const data = await invoke('triageAllUntriaged', { projectKey: radar?.projectKey });
      syncRadarData(data);
      recordDamageBaseline(data.projectKey, data.dealtDamage);
    } catch (err) {
      setError(err?.message || 'Failed to triage untriaged bugs.');
    } finally {
      setTriagingAll(false);
    }
  };

  const handleQuickCreateQuest = async (issueKey) => {
    await runRowMutation(issueKey, 'createQuestFromRadar');
    setExpandedIssue(issueKey);
  };

  const handleAddInlineStep = async (issueKey) => {
    const text = (newStepTextByIssue[issueKey] || '').trim();
    if (!text) return;
    await runRowMutation(issueKey, 'addQuestStepFromRadar', { text });
    setNewStepTextByIssue((prev) => ({ ...prev, [issueKey]: '' }));
  };

  const handleDraftSpecFromRadar = async (issueKey) => {
    setRowBusy((prev) => ({ ...prev, [issueKey]: true }));
    setError(null);
    setDraftSpecNotice(null);
    try {
      const res = await invoke('draftSpecFromRadar', {
        projectKey: radar?.projectKey,
        issueKey,
      });
      if (res?.radar) {
        syncRadarData(res.radar);
      }
      if (res?.page) {
        setDraftSpecNotice(res.page);
      }
    } catch (err) {
      setError(err?.message || `Failed to create draft spec for ${issueKey}.`);
    } finally {
      setRowBusy((prev) => ({ ...prev, [issueKey]: false }));
    }
  };

  const displayArena = useMemo(() => {
    if (!radar) return null;
    if (!previewState) {
      return {
        isPreview: false,
        hpPercent: radar.hpPercent,
        currentHp: radar.currentHp ?? 0,
        maxHp: radar.maxHp ?? 0,
        bossPhase: radar.bossPhase,
        statusBanner: radar.statusBanner,
        bossProfile: radar.bossProfile,
      };
    }

    const customBosses = radar.settings?.bosses || DEFAULT_PROJECT_SETTINGS.bosses;
    const stages = getPreviewStages(previewState.archetype);
    const stageMeta = stages.find((s) => s.key === previewState.stage) || stages[0];

    if (stageMeta.key === 'defeated') {
      const vCustom = customBosses.victory || DEFAULT_PROJECT_SETTINGS.bosses.victory;
      return {
        isPreview: true,
        hpPercent: 0,
        currentHp: 0,
        maxHp: 0,
        bossPhase: 'DEFEATED',
        statusBanner: radar.settings?.shipReadyBanner || 'Ready to ship.',
        bossProfile: {
          archetype: 'victory',
          name: vCustom.name,
          subtitle: vCustom.subtitle,
          damageStage: 'defeated',
          sprite: BOSS_ARCHETYPES.victory.sprites.defeated,
          taunt: vCustom.taunts.defeated,
        },
      };
    }

    const archKey = previewState.archetype || 'crash';
    const bCustom = customBosses[archKey] || DEFAULT_PROJECT_SETTINGS.bosses[archKey];
    return {
      isPreview: true,
      hpPercent: stageMeta.hp,
      currentHp: stageMeta.hp,
      maxHp: 100,
      bossPhase: stageMeta.phase,
      statusBanner: `Previewing ${bCustom.name} (${stageMeta.label})`,
      bossProfile: {
        archetype: archKey,
        name: bCustom.name,
        subtitle: bCustom.subtitle,
        damageStage: stageMeta.key,
        sprite: BOSS_ARCHETYPES[archKey].sprites[stageMeta.key],
        taunt: bCustom.taunts[stageMeta.key],
      },
    };
  }, [radar, previewState]);

  const filteredThreats = useMemo(() => {
    const all = Array.isArray(radar?.threats) ? radar.threats : [];
    const byTab = all.filter((t) => {
      if (activeFilter === 'ALL') return true;
      if (activeFilter === 'OPEN_QUEST') return t.questStatus === QUEST_STATUS.OPEN;
      return t.verdict === activeFilter;
    });

    const needle = searchQuery.trim().toLowerCase();
    const bySearch = needle
      ? byTab.filter(
          (t) =>
            String(t.issueKey || '').toLowerCase().includes(needle) ||
            String(t.summary || '').toLowerCase().includes(needle)
        )
      : byTab;

    return [...bySearch].sort((a, b) => {
      if (sortBy === 'PRIORITY') {
        const diff = (PRIORITY_RANK[b.priority] || 0) - (PRIORITY_RANK[a.priority] || 0);
        if (diff !== 0) return diff;
      } else if (sortBy === 'KEY') {
        return String(a.issueKey || '').localeCompare(String(b.issueKey || ''));
      }
      return (b.weight || 0) - (a.weight || 0) || String(a.issueKey || '').localeCompare(String(b.issueKey || ''));
    });
  }, [radar, activeFilter, searchQuery, sortBy]);

  if (loading && !radar) {
    return (
      <div className="pq-page">
        <div className="pq-arena pq-loading-arena" role="status" aria-live="polite">
          <div className="pq-radar-loader" aria-hidden="true">
            <div className="pq-radar-sweep" />
            <div className="pq-radar-ring" />
            <div className="pq-radar-core" />
          </div>
          <div>
            <div className="pq-loading-title">Scanning Patch Boss Radar</div>
            <div className="pq-loading-sub">
              Syncing Jira threats, Confluence specs, and QA quests...
            </div>
          </div>
        </div>

        <section className="pq-kpi-grid" aria-hidden="true">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div key={idx} className="pq-kpi-card pq-skeleton-card">
              <div className="pq-skeleton-line pq-skeleton-line-sm" />
              <div className="pq-skeleton-line pq-skeleton-line-lg" />
            </div>
          ))}
        </section>

        <section className="pq-table-card pq-skeleton-card" aria-hidden="true">
          <div className="pq-skeleton-line pq-skeleton-line-sm" />
          <div className="pq-skeleton-line" />
          <div className="pq-skeleton-line" />
          <div className="pq-skeleton-line" />
        </section>
      </div>
    );
  }

  if (error && !radar) {
    return (
      <div className="pq-page">
        <div className="pq-error">
          <div>{error}</div>
          <div style={{ marginTop: 10 }}>
            <button className="pq-btn pq-btn-sm" onClick={loadRadar}>
              <RefreshIcon />
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  const counts = radar?.counts || {};
  const weights = radar?.settings?.hpWeights || DEFAULT_PROJECT_SETTINGS.hpWeights;
  const boss = displayArena?.bossProfile;
  const hpPercent = displayArena?.hpPercent ?? 0;
  const liveShipReady = Boolean(
    radar?.shipReady ?? (radar?.hpPercent === 0 && (counts.untriagedBugCount ?? 0) === 0)
  );
  const isVictory = displayArena?.isPreview
    ? displayArena.bossPhase === 'DEFEATED'
    : liveShipReady;
  const debuffs = Array.isArray(radar?.debuffs) ? radar.debuffs : [];
  const spaces = Array.isArray(radar?.spaces) ? radar.spaces : [];
  const battleLog = Array.isArray(radar?.battleLog) ? radar.battleLog : [];
  const leaderboard = Array.isArray(radar?.leaderboard) ? radar.leaderboard : [];
  const editingBoss =
    draftSettings.bosses?.[selectedBossEdit] || DEFAULT_PROJECT_SETTINGS.bosses.crash;

  const updateBossField = (field, value) => {
    setDraftSettings((prev) => ({
      ...prev,
      bosses: {
        ...prev.bosses,
        [selectedBossEdit]: {
          ...prev.bosses[selectedBossEdit],
          [field]: value,
        },
      },
    }));
  };

  const updateBossTaunt = (stage, value) => {
    setDraftSettings((prev) => ({
      ...prev,
      bosses: {
        ...prev.bosses,
        [selectedBossEdit]: {
          ...prev.bosses[selectedBossEdit],
          taunts: {
            ...prev.bosses[selectedBossEdit].taunts,
            [stage]: value,
          },
        },
      },
    }));
  };

  return (
    <div className="pq-page">
      <div className="pq-header">
        <div>
          <div className="pq-title-row">
            <h1 className="pq-title">Patch Boss Radar ({radar.projectKey})</h1>
            <span
              className={`pq-ship-gate ${
                liveShipReady ? 'pq-gate-ready' : 'pq-gate-blocked'
              }`}
            >
              <ShieldIcon />
              {liveShipReady ? 'Ready to Ship' : 'Release Blocked'}
            </span>
          </div>
          <p className="pq-subtitle">
            {`Weights: Real Bug ${weights.realBug} HP · Design Gap ${weights.designGap} HP · QA Quest ${weights.quest} HP`}
          </p>
        </div>

        <div className="pq-header-actions">
          <button
            className="pq-btn pq-btn-primary"
            disabled={loading || publishing}
            onClick={handlePublishReport}
          >
            {publishing ? <SpinnerIcon /> : <DocumentIcon />}
            {publishing ? 'Publishing...' : 'Publish to Confluence'}
          </button>
          <button className="pq-btn" disabled={!radar} onClick={handleCopySummary}>
            {copied ? <CheckIcon /> : <CopyIcon />}
            {copied ? 'Copied' : 'Copy Summary'}
          </button>
          <button
            className="pq-btn"
            disabled={loading || resettingCycle}
            onClick={handleResetCycle}
          >
            {resettingCycle ? <SpinnerIcon /> : <ResetIcon />}
            {resettingCycle ? 'Resetting...' : 'New Cycle'}
          </button>
          <button
            className={`pq-btn ${customizerOpen ? 'pq-btn-active' : ''}`}
            aria-expanded={customizerOpen}
            onClick={() => (customizerOpen ? closeCustomizer() : setCustomizerOpen(true))}
          >
            <SlidersIcon />
            Customize
          </button>
          <button className="pq-btn" disabled={loading} onClick={loadRadar}>
            {loading ? <SpinnerIcon /> : <RefreshIcon />}
            {loading ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {reportPage ? (
        <div className="pq-success-banner">
          <div>
            <span>Release report published to Confluence: </span>
            {reportPage.url ? (
              <button className="pq-inline-link" onClick={() => openExternalOrJira(reportPage.url)}>
                {reportPage.title}
              </button>
            ) : (
              <strong>{reportPage.title}</strong>
            )}
          </div>
          <button
            className="pq-banner-dismiss"
            aria-label="Dismiss"
            onClick={() => setReportPage(null)}
          >
            <CloseIcon />
          </button>
        </div>
      ) : null}

      {settingsNotice ? (
        <div className="pq-success-banner">
          <span>{settingsNotice}</span>
          <button
            className="pq-banner-dismiss"
            aria-label="Dismiss"
            onClick={() => setSettingsNotice(null)}
          >
            <CloseIcon />
          </button>
        </div>
      ) : null}

      {draftSpecNotice ? (
        <div className="pq-success-banner">
          <div>
            <span>Draft spec created in Confluence: </span>
            {draftSpecNotice.url ? (
              <button
                className="pq-inline-link"
                onClick={() => openExternalOrJira(draftSpecNotice.url)}
              >
                {draftSpecNotice.title}
              </button>
            ) : (
              <strong>{draftSpecNotice.title}</strong>
            )}
          </div>
          <button
            className="pq-banner-dismiss"
            aria-label="Dismiss"
            onClick={() => setDraftSpecNotice(null)}
          >
            <CloseIcon />
          </button>
        </div>
      ) : null}

      {error ? <div className="pq-error">{error}</div> : null}

      {customizerOpen ? (
        <section className="pq-customizer">
          <div className="pq-customizer-head">
            <div className="pq-tab-group">
              <button
                className={`pq-tab-btn ${customTab === 'copy' ? 'pq-tab-btn-active' : ''}`}
                onClick={() => setCustomTab('copy')}
              >
                Copy &amp; Weights
              </button>
              <button
                className={`pq-tab-btn ${customTab === 'preview' ? 'pq-tab-btn-active' : ''}`}
                onClick={() => setCustomTab('preview')}
              >
                Boss Stage Preview
              </button>
            </div>
            <div className="pq-customizer-head-actions">
              <button
                className="pq-btn"
                aria-label="Close Customize"
                onClick={closeCustomizer}
              >
                <CloseIcon />
                Close
              </button>
            </div>
          </div>

          {customTab === 'copy' ? (
            <>
              <div className="pq-form-grid">
                <div className="pq-field">
                  <label>Judge Comment Prefix ({'{issueKey}'})</label>
                  <input
                    className="pq-input"
                    value={draftSettings.judgePrefix}
                    onChange={(e) =>
                      setDraftSettings((prev) => ({ ...prev, judgePrefix: e.target.value }))
                    }
                  />
                </div>
                <div className="pq-field">
                  <label>Neutral Comment Prefix ({'{issueKey}'})</label>
                  <input
                    className="pq-input"
                    value={draftSettings.neutralPrefix}
                    onChange={(e) =>
                      setDraftSettings((prev) => ({ ...prev, neutralPrefix: e.target.value }))
                    }
                  />
                </div>
                <div className="pq-field">
                  <label>Ship Ready Banner (0% HP)</label>
                  <input
                    className="pq-input"
                    value={draftSettings.shipReadyBanner}
                    onChange={(e) =>
                      setDraftSettings((prev) => ({ ...prev, shipReadyBanner: e.target.value }))
                    }
                  />
                </div>
                <div className="pq-field">
                  <label>Pinned Confluence Space (Spec Search &amp; Reports)</label>
                  <select
                    className="pq-input"
                    value={draftSettings.confluenceSpaceId || ''}
                    onChange={(e) => {
                      const chosenId = e.target.value;
                      const match = spaces.find((s) => s.id === chosenId);
                      setDraftSettings((prev) => ({
                        ...prev,
                        confluenceSpaceId: chosenId,
                        confluenceSpaceKey: match?.key || '',
                      }));
                    }}
                  >
                    <option value="">All Spaces (Auto-detect team space)</option>
                    {spaces.map((s) => (
                      <option key={s.id} value={s.id}>
                        {`${s.name} (${s.key})`}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="pq-field">
                  <label>Live Boss Roster</label>
                  <select
                    className="pq-input"
                    value={draftSettings.bossMode || 'auto'}
                    onChange={(e) =>
                      setDraftSettings((prev) => ({ ...prev, bossMode: e.target.value }))
                    }
                  >
                    <option value="auto">Auto-Match by Threat Type (Recommended)</option>
                    {PREVIEW_ARCHETYPES.map((arch) => (
                      <option key={arch.key} value={arch.key}>
                        {`Always Show: ${arch.label}`}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="pq-weights-row">
                <div className="pq-field">
                  <label>Real Bug HP Weight</label>
                  <input
                    className="pq-input"
                    type="number"
                    min="5"
                    max="100"
                    value={draftSettings.hpWeights.realBug}
                    onChange={(e) =>
                      setDraftSettings((prev) => ({
                        ...prev,
                        hpWeights: { ...prev.hpWeights, realBug: e.target.value },
                      }))
                    }
                  />
                </div>
                <div className="pq-field">
                  <label>Design Gap HP Weight</label>
                  <input
                    className="pq-input"
                    type="number"
                    min="5"
                    max="100"
                    value={draftSettings.hpWeights.designGap}
                    onChange={(e) =>
                      setDraftSettings((prev) => ({
                        ...prev,
                        hpWeights: { ...prev.hpWeights, designGap: e.target.value },
                      }))
                    }
                  />
                </div>
                <div className="pq-field">
                  <label>QA Quest HP Weight</label>
                  <input
                    className="pq-input"
                    type="number"
                    min="5"
                    max="100"
                    value={draftSettings.hpWeights.quest}
                    onChange={(e) =>
                      setDraftSettings((prev) => ({
                        ...prev,
                        hpWeights: { ...prev.hpWeights, quest: e.target.value },
                      }))
                    }
                  />
                </div>
              </div>

              <div className="pq-boss-editor">
                <div className="pq-chip-row">
                  {PREVIEW_ARCHETYPES.map((arch) => (
                    <button
                      key={arch.key}
                      className={`pq-chip ${
                        selectedBossEdit === arch.key ? 'pq-chip-active' : ''
                      }`}
                      onClick={() => setSelectedBossEdit(arch.key)}
                    >
                      {arch.label}
                    </button>
                  ))}
                </div>
                <div className="pq-form-grid">
                  <div className="pq-field">
                    <label>Boss Name</label>
                    <input
                      className="pq-input"
                      value={editingBoss.name}
                      onChange={(e) => updateBossField('name', e.target.value)}
                    />
                  </div>
                  <div className="pq-field">
                    <label>Boss Subtitle</label>
                    <input
                      className="pq-input"
                      value={editingBoss.subtitle}
                      onChange={(e) => updateBossField('subtitle', e.target.value)}
                    />
                  </div>
                </div>
                <div className="pq-field">
                  <label>Enraged Taunt (70-100% HP)</label>
                  <input
                    className="pq-input"
                    value={editingBoss.taunts.enraged || ''}
                    onChange={(e) => updateBossTaunt('enraged', e.target.value)}
                  />
                </div>
                <div className="pq-field">
                  <label>
                    {selectedBossEdit === 'vp' || selectedBossEdit === 'customer'
                      ? 'Warming Up Taunt (35-69% HP)'
                      : 'Bruised Taunt (35-69% HP)'}
                  </label>
                  <input
                    className="pq-input"
                    value={editingBoss.taunts.bruised || ''}
                    onChange={(e) => updateBossTaunt('bruised', e.target.value)}
                  />
                </div>
                <div className="pq-field">
                  <label>
                    {selectedBossEdit === 'vp' || selectedBossEdit === 'customer'
                      ? 'Pleased / Nearly Ready Taunt (1-34% HP)'
                      : 'Panicking Taunt (1-34% HP)'}
                  </label>
                  <input
                    className="pq-input"
                    value={editingBoss.taunts.panicking || ''}
                    onChange={(e) => updateBossTaunt('panicking', e.target.value)}
                  />
                </div>
              </div>

              <div className="pq-customizer-footer">
                <button
                  className="pq-btn"
                  disabled={savingSettings}
                  onClick={handleResetSettings}
                >
                  Reset Defaults
                </button>
                <button
                  className="pq-btn pq-btn-primary"
                  disabled={savingSettings}
                  onClick={handleSaveSettings}
                >
                  {savingSettings ? <SpinnerIcon /> : null}
                  {savingSettings ? 'Saving...' : 'Save Settings'}
                </button>
              </div>
            </>
          ) : (
            <div className="pq-boss-editor">
              <div className="pq-chip-row">
                <button
                  className={`pq-chip ${!previewState ? 'pq-chip-active' : ''}`}
                  onClick={() => setPreviewState(null)}
                >
                  Live Project Boss
                </button>
                {PREVIEW_ARCHETYPES.map((arch) => (
                  <button
                    key={arch.key}
                    className={`pq-chip ${
                      previewState?.archetype === arch.key ? 'pq-chip-active' : ''
                    }`}
                    onClick={() =>
                      setPreviewState((prev) => ({
                        archetype: arch.key,
                        stage: prev?.stage || 'enraged',
                      }))
                    }
                  >
                    {arch.label}
                  </button>
                ))}
              </div>
              {previewState ? (
                <div className="pq-chip-row">
                  {getPreviewStages(previewState.archetype).map((st) => (
                    <button
                      key={st.key}
                      className={`pq-chip ${
                        previewState.stage === st.key ? 'pq-chip-active' : ''
                      }`}
                      onClick={() => setPreviewState((prev) => ({ ...prev, stage: st.key }))}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          )}
        </section>
      ) : null}

      <section className="pq-arena">
        {loading || triagingAll ? (
          <div className="pq-arena-loading-bar" aria-hidden="true" />
        ) : null}
        {displayArena.isPreview ? (
          <div className="pq-preview-bar">
            <span>Previewing boss sprite and copy. Live project metrics are unchanged.</span>
            <button className="pq-btn" onClick={() => setPreviewState(null)}>
              Return to Live
            </button>
          </div>
        ) : null}

        <div className="pq-arena-main">
          <div
            className={`pq-sprite-stage ${
              damagePopup && !displayArena.isPreview ? 'pq-stage-hit' : ''
            } ${isVictory && !displayArena.isPreview ? 'pq-stage-victory' : ''}`}
          >
            <span
              className={`pq-mode-pill ${
                displayArena.isPreview ? 'pq-mode-preview' : 'pq-mode-live'
              }`}
            >
              {displayArena.isPreview ? 'Preview' : 'Live'}
            </span>
            {damagePopup && !displayArena.isPreview ? (
              <div className="pq-damage-popup">
                {damagePopup.ko
                  ? `-${damagePopup.delta} HP · BOSS CLEARED`
                  : `-${damagePopup.delta} HP`}
              </div>
            ) : null}
            <div className="pq-sprite-shadow" />
            {boss?.sprite ? (
              <img
                key={boss.sprite}
                src={boss.sprite}
                alt={boss.name}
                className={`pq-sprite-img pq-anim-${boss.damageStage || 'enraged'} ${
                  damagePopup && !displayArena.isPreview ? 'pq-hit-flash' : ''
                }`}
              />
            ) : null}
          </div>

          <div className="pq-arena-info">
            <div className="pq-boss-top">
              <div>
                <h2 className="pq-boss-name">
                  <span>{boss?.name}</span>
                  <span className={`pq-phase-badge ${getPhaseClass(displayArena.bossPhase)}`}>
                    {displayArena.bossPhase === 'DEFEATED' ? 'VICTORY' : displayArena.bossPhase}
                  </span>
                </h2>
                <p className="pq-boss-sub">{boss?.subtitle}</p>
              </div>
              <div className="pq-hp-readout">
                {!displayArena.isPreview && displayArena.maxHp > 0
                  ? `HP ${hpPercent}% · ${displayArena.currentHp}/${displayArena.maxHp}`
                  : `HP ${hpPercent}%`}
              </div>
            </div>

            <div className="pq-hp-track" aria-label={`Patch Boss HP ${hpPercent}%`}>
              <div
                className={`pq-hp-fill ${displayArena.isPreview ? 'pq-hp-fill-instant' : ''}`}
                style={{
                  width: `${hpPercent}%`,
                  backgroundColor: getHpColor(hpPercent),
                }}
              />
              <div className="pq-hp-segments">
                {Array.from({ length: 10 }).map((_, i) => (
                  <span key={i} />
                ))}
              </div>
            </div>

            <div className={`pq-taunt ${isVictory ? 'pq-taunt-victory' : ''}`}>
              {isVictory
                ? radar?.settings?.shipReadyBanner || boss?.taunt || displayArena.statusBanner
                : boss?.taunt || displayArena.statusBanner}
            </div>

            {!(displayArena.isPreview || isVictory) ? (
              <div className="pq-debuffs">
                <div className="pq-debuff-pills">
                  {debuffs.map((d) => (
                    <span key={d.key} className={`pq-debuff-pill ${getDebuffClass(d.appearance)}`}>
                      {d.label}
                    </span>
                  ))}
                </div>
                <div className="pq-debuff-notes">
                  {debuffs.map((d) => (
                    <span key={`${d.key}-note`}>{d.detail}</span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {displayArena.isPreview ? (
          <div className="pq-telemetry-heading">Live Project Metrics</div>
        ) : null}

        <div className="pq-telemetry-bar">
          <div className="pq-telemetry-item">
            <span className="pq-telemetry-label">Boss HP Lost</span>
            <span className="pq-telemetry-val">{`${radar.dealtDamage ?? 0} HP`}</span>
          </div>
          <div className="pq-telemetry-item">
            <span className="pq-telemetry-label">Quests Verified</span>
            <span className="pq-telemetry-val">{counts.verifiedQuestCount ?? 0}</span>
          </div>
          <div className="pq-telemetry-item">
            <span className="pq-telemetry-label">Spec Coverage</span>
            <span className="pq-telemetry-val">{`${counts.specCoveragePercent ?? 0}%`}</span>
          </div>
          <div className="pq-telemetry-item">
            <span className="pq-telemetry-label">Active Threats</span>
            <span className="pq-telemetry-val">
              {Array.isArray(radar.threats) ? radar.threats.length : 0}
            </span>
          </div>
        </div>
      </section>

      <section className="pq-kpi-grid">
        <div className="pq-kpi-card">
          <div className="pq-kpi-label">{`Open Real Bugs (${weights.realBug} HP)`}</div>
          <div className="pq-kpi-value">{counts.realBugCount ?? 0}</div>
        </div>
        <div className="pq-kpi-card">
          <div className="pq-kpi-label">{`Open Design Gaps (${weights.designGap} HP)`}</div>
          <div className="pq-kpi-value">{counts.designGapCount ?? 0}</div>
        </div>
        <div className="pq-kpi-card">
          <div className="pq-kpi-label">{`Remaining Quests (${weights.quest} HP)`}</div>
          <div className="pq-kpi-value">{counts.openQuestCount ?? 0}</div>
        </div>
        <div className="pq-kpi-card">
          <div className="pq-kpi-label">Untriaged Open Bugs</div>
          <div className="pq-kpi-value">{counts.untriagedBugCount ?? 0}</div>
        </div>
      </section>

      <section className="pq-table-card">
        <div className="pq-table-header">
          <h3 className="pq-table-title">
            Active Threats &amp; QA Quests ({filteredThreats.length})
          </h3>
          <div className="pq-table-tools">
            <div className="pq-search-wrap">
              <span className="pq-search-icon">
                <SearchIcon />
              </span>
              <input
                className="pq-search-input"
                type="search"
                placeholder="Search key or summary..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
            <select
              className="pq-sort-select"
              aria-label="Sort threats"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="WEIGHT">Sort: HP Impact</option>
              <option value="PRIORITY">Sort: Priority</option>
              <option value="KEY">Sort: Issue Key</option>
            </select>
            {(counts.untriagedBugCount ?? 0) > 0 ? (
              <button
                className="pq-btn pq-btn-primary pq-btn-sm"
                disabled={triagingAll || loading}
                onClick={handleTriageAll}
              >
                {triagingAll ? <SpinnerIcon /> : <PlayIcon />}
                {triagingAll
                  ? 'Triaging...'
                  : (counts.untriagedBugCount ?? 0) > 10
                    ? `Triage Next 10 Untriaged (${counts.untriagedBugCount})`
                    : `Triage Untriaged (${counts.untriagedBugCount})`}
              </button>
            ) : null}
            <div className="pq-filter-bar">
              {FILTERS.map((f) => (
                <button
                  key={f.key}
                  className={`pq-filter-pill ${
                    activeFilter === f.key ? 'pq-filter-pill-active' : ''
                  }`}
                  onClick={() => setActiveFilter(f.key)}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {filteredThreats.length === 0 ? (
          <div className="pq-empty">
            {Array.isArray(radar?.threats) && radar.threats.length === 0
              ? 'No open threats detected in this project. Create a Jira bug or select your team Confluence space in Customize to test Bug Court.'
              : 'No matching threats in this filter.'}
          </div>
        ) : (
          <div className="pq-table-wrap">
          <table className="pq-table">
            <thead>
              <tr>
                <th>Issue</th>
                <th>Summary</th>
                <th>Bug Court Verdict</th>
                <th>Quest Status</th>
                <th>Priority</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredThreats.map((item) => {
                const isBusy = Boolean(rowBusy[item.issueKey]);
                const isExpanded = expandedIssue === item.issueKey;
                const steps = Array.isArray(item.questSteps) ? item.questSteps : [];
                const canComplete =
                  item.questStatus === QUEST_STATUS.OPEN &&
                  steps.length > 0 &&
                  steps.every((s) => s.done);
                const draftStep = newStepTextByIssue[item.issueKey] || '';

                return (
                  <React.Fragment key={item.issueKey}>
                    <tr>
                      <td>
                        <button
                          className="pq-issue-link"
                          onClick={() => openIssue(item.issueKey)}
                        >
                          {item.issueKey}
                        </button>
                      </td>
                      <td>{item.summary}</td>
                      <td>{renderVerdictBadge(item.verdict)}</td>
                      <td>{renderQuestBadge(item.questStatus, item.questProgress)}</td>
                      <td>{item.priority}</td>
                      <td>
                        <div className="pq-action-cell">
                          {item.verdict === 'UNTRIAGED' ? (
                            <button
                              className="pq-btn pq-btn-sm pq-btn-primary"
                              disabled={isBusy}
                              onClick={() =>
                                runRowMutation(item.issueKey, 'triageIssueFromRadar')
                              }
                            >
                              {isBusy ? <SpinnerIcon /> : <PlayIcon />}
                              {isBusy ? 'Checking...' : 'Run Check'}
                            </button>
                          ) : null}

                          {item.verdict !== 'UNTRIAGED' &&
                          item.verdict !== VERDICTS.WORKING_AS_INTENDED &&
                          item.questStatus === 'NONE' ? (
                            <button
                              className="pq-btn pq-btn-sm"
                              disabled={isBusy}
                              onClick={() => handleQuickCreateQuest(item.issueKey)}
                            >
                              {isBusy ? <SpinnerIcon /> : <PlusIcon />}
                              Create Quest
                            </button>
                          ) : null}

                          {item.questStatus !== 'NONE' ||
                          item.rationale ||
                          (item.citations && item.citations.length > 0) ? (
                            <button
                              className={`pq-btn pq-btn-sm ${
                                isExpanded ? 'pq-btn-active' : ''
                              }`}
                              onClick={() =>
                                setExpandedIssue(isExpanded ? null : item.issueKey)
                              }
                            >
                              {isExpanded ? <ChevronDownIcon /> : <ChevronRightIcon />}
                              {item.questStatus !== 'NONE' ? 'Checklist' : 'Details'}
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>

                    {isExpanded ? (
                      <tr className="pq-drawer-row">
                        <td colSpan={6}>
                          <div className="pq-drawer-grid">
                            <div className="pq-drawer-card">
                              <div className="pq-drawer-heading">
                                <span>Bug Court Evidence</span>
                                <button
                                  className="pq-btn pq-btn-sm"
                                  disabled={isBusy}
                                  onClick={() =>
                                    runRowMutation(item.issueKey, 'triageIssueFromRadar')
                                  }
                                >
                                  {isBusy ? <SpinnerIcon /> : <RefreshIcon />}
                                  Re-check Specs
                                </button>
                              </div>
                              <p className="pq-rationale-text">
                                {item.rationale ||
                                  'No Bug Court ruling rationale recorded yet.'}
                              </p>
                              {Array.isArray(item.citations) && item.citations.length > 0 ? (
                                <div className="pq-citation-list">
                                  {item.citations.map((c, idx) => (
                                    <button
                                      key={`${item.issueKey}-cite-${idx}`}
                                      className="pq-citation-link"
                                      onClick={() => openExternalOrJira(c.url)}
                                    >
                                      <ExternalIcon />
                                      <span>{c.title || 'Confluence Spec'}</span>
                                    </button>
                                  ))}
                                </div>
                              ) : null}
                              <div className="pq-drawer-actions">
                                {item.verdict !== 'UNTRIAGED' ? (
                                  <button
                                    className="pq-btn pq-btn-sm"
                                    disabled={isBusy}
                                    onClick={() =>
                                      runRowMutation(item.issueKey, 'postVerdictCommentFromRadar')
                                    }
                                  >
                                    {isBusy ? <SpinnerIcon /> : <DocumentIcon />}
                                    Post Jira Comment
                                  </button>
                                ) : null}
                                {item.verdict === VERDICTS.DESIGN_GAP ? (
                                  <button
                                    className="pq-btn pq-btn-sm"
                                    disabled={isBusy}
                                    onClick={() => handleDraftSpecFromRadar(item.issueKey)}
                                  >
                                    {isBusy ? <SpinnerIcon /> : <PlusIcon />}
                                    Draft Confluence Spec
                                  </button>
                                ) : null}
                                <button
                                  className="pq-btn pq-btn-success pq-btn-sm"
                                  disabled={isBusy}
                                  onClick={() =>
                                    runRowMutation(item.issueKey, 'resolveIssueFromRadar')
                                  }
                                >
                                  {isBusy ? <SpinnerIcon /> : <CheckIcon />}
                                  {item.verdict === VERDICTS.REAL_BUG
                                    ? `Mark Done (-${weights.realBug} HP)`
                                    : item.verdict === VERDICTS.DESIGN_GAP
                                      ? `Mark Done (-${weights.designGap} HP)`
                                      : 'Mark Issue Done'}
                                </button>
                              </div>
                            </div>

                            <div className="pq-drawer-card">
                              <div className="pq-drawer-heading">
                                <span>Inline QA Quest</span>
                                <span>{item.questProgress !== '-' ? item.questProgress : ''}</span>
                              </div>

                              {item.questStatus === 'NONE' ? (
                                <div>
                                  {item.verdict === VERDICTS.WORKING_AS_INTENDED ? (
                                    <p className="pq-rationale-text">
                                      Working as Intended issues do not require a QA Quest.
                                    </p>
                                  ) : (
                                    <button
                                      className="pq-btn pq-btn-primary pq-btn-sm"
                                      disabled={isBusy}
                                      onClick={() => handleQuickCreateQuest(item.issueKey)}
                                    >
                                      {isBusy ? <SpinnerIcon /> : <PlusIcon />}
                                      Start QA Quest
                                    </button>
                                  )}
                                </div>
                              ) : (
                                <>
                                  <div className="pq-checklist">
                                    {steps.map((step) => (
                                      <label key={step.id} className="pq-check-item">
                                        <input
                                          type="checkbox"
                                          checked={Boolean(step.done)}
                                          disabled={
                                            isBusy || item.questStatus === QUEST_STATUS.VERIFIED
                                          }
                                          onChange={(e) =>
                                            runRowMutation(
                                              item.issueKey,
                                              'toggleQuestStepFromRadar',
                                              {
                                                stepId: step.id,
                                                done: e.target.checked,
                                              }
                                            )
                                          }
                                        />
                                        <span className={step.done ? 'pq-check-done' : ''}>
                                          {step.text}
                                        </span>
                                      </label>
                                    ))}
                                  </div>

                                  {item.questStatus !== QUEST_STATUS.VERIFIED ? (
                                    <>
                                      <div className="pq-add-step-row">
                                        <input
                                          className="pq-input"
                                          placeholder="Add verification step..."
                                          value={draftStep}
                                          onChange={(e) =>
                                            setNewStepTextByIssue((prev) => ({
                                              ...prev,
                                              [item.issueKey]: e.target.value,
                                            }))
                                          }
                                        />
                                        <button
                                          className="pq-btn pq-btn-sm"
                                          disabled={isBusy || !draftStep.trim()}
                                          onClick={() => handleAddInlineStep(item.issueKey)}
                                        >
                                          Add
                                        </button>
                                      </div>

                                      <div className="pq-drawer-footer">
                                        <button
                                          className="pq-btn pq-btn-success pq-btn-sm"
                                          disabled={isBusy || !canComplete}
                                          onClick={() =>
                                            runRowMutation(
                                              item.issueKey,
                                              'completeQuestFromRadar'
                                            )
                                          }
                                        >
                                          {isBusy ? <SpinnerIcon /> : <CheckIcon />}
                                          {isBusy
                                            ? 'Posting...'
                                            : `Complete & Deal -${weights.quest} HP`}
                                        </button>
                                      </div>
                                    </>
                                  ) : (
                                    <div className="pq-drawer-footer">
                                      <span className="pq-lozenge pq-loz-verified">
                                        Verified · Jira comment logged
                                      </span>
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    ) : null}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
          </div>
        )}
      </section>

      <section className="pq-bottom-grid">
        <div className="pq-table-card">
          <div className="pq-table-header">
            <h3 className="pq-table-title pq-title-with-icon">
              <AwardIcon />
              <span>{`QA Squad Leaderboard (${leaderboard.length})`}</span>
            </h3>
          </div>
          {leaderboard.length === 0 ? (
            <div className="pq-empty">
              Verify quests, resolve bugs, or draft specs in this cycle to score boss damage.
            </div>
          ) : (
            <div className="pq-lb-list">
              {leaderboard.map((row) => (
                <div key={row.name} className="pq-lb-row">
                  <span
                    className={`pq-lb-rank ${row.rank <= 3 ? `pq-lb-rank-${row.rank}` : ''}`}
                  >
                    {row.rank === 1 ? (
                      <PixelRank1Icon />
                    ) : row.rank === 2 ? (
                      <PixelRank2Icon />
                    ) : row.rank === 3 ? (
                      <PixelRank3Icon />
                    ) : null}
                    <span>{`#${row.rank}`}</span>
                  </span>
                  <div className="pq-lb-main">
                    <div className="pq-lb-top">
                      <span className="pq-lb-name">{row.name}</span>
                      <span className="pq-lb-dmg">{`${row.damageDealt} HP dealt`}</span>
                    </div>
                    <div className="pq-lb-bar-track">
                      <div
                        className="pq-lb-bar-fill"
                        style={{ width: `${row.sharePercent}%` }}
                      />
                    </div>
                    <div className="pq-lb-meta">
                      {[
                        `${row.questsVerified} quest${row.questsVerified === 1 ? '' : 's'}`,
                        `${row.issuesResolved} fix${row.issuesResolved === 1 ? '' : 'es'}`,
                        `${row.specsDrafted} spec${row.specsDrafted === 1 ? '' : 's'}`,
                        `${row.verdictsRuled} ruling${row.verdictsRuled === 1 ? '' : 's'}`,
                      ].join(' · ')}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="pq-table-card">
          <div className="pq-table-header">
            <h3 className="pq-table-title">QA Battle Log ({battleLog.length})</h3>
          </div>
          {battleLog.length === 0 ? (
            <div className="pq-empty">
              No combat events logged yet. Run a Bug Court check or verify a QA Quest to begin.
            </div>
          ) : (
            <div className="pq-log-list">
              {battleLog.slice(0, 8).map((entry) => (
                <div key={entry.id} className="pq-log-item">
                  <span
                    className={`pq-log-tag pq-log-${String(entry.type || 'event').toLowerCase()}`}
                  >
                    {LOG_TAG_LABELS[entry.type] || String(entry.type || 'EVENT').replace(/_/g, ' ')}
                  </span>
                  <div className="pq-log-body">
                    {entry.actor ? <span className="pq-log-actor">{entry.actor}</span> : null}
                    {entry.issueKey && entry.issueKey !== radar.projectKey ? (
                      <button
                        className="pq-issue-link"
                        onClick={() => openIssue(entry.issueKey)}
                      >
                        {entry.issueKey}
                      </button>
                    ) : null}
                    <span className="pq-log-detail">{entry.detail || entry.summary}</span>
                  </div>
                  <span className="pq-log-time">
                    <ClockIcon />
                    {entry.timestamp ? entry.timestamp.slice(11, 16) + ' UTC' : ''}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
