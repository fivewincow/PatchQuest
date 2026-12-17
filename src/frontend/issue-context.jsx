import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Box,
  Button,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { QUEST_STATUS, VERDICTS, VERDICT_META } from '../shared/constants.js';

const boxStyle = xcss({
  padding: 'space.150',
  backgroundColor: 'elevation.surface.sunken',
  borderRadius: 'border.radius',
});

const IssueContextApp = () => {
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState(null);
  const [error, setError] = useState(null);

  const loadState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await invoke('getPanelState');
      setState(data);
    } catch (err) {
      setError(err?.message || 'Failed to load PatchQuest summary.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const handleRunTrial = async () => {
    setBusy('trial');
    setError(null);
    setNotice(null);
    try {
      const res = await invoke('runQuickBugCourt', { judgeTone: true, postComment: true });
      setState({ issue: res.issue, verdict: res.verdict, quest: res.quest });
      setNotice('Verdict updated and posted to comments.');
    } catch (err) {
      setError(err?.message || 'Failed to run Bug Court check.');
    } finally {
      setBusy('');
    }
  };

  const handleCreateQuest = async () => {
    setBusy('quest');
    setError(null);
    setNotice(null);
    try {
      const res = await invoke('createQuest', {
        verdict: state?.verdict?.verdict || VERDICTS.REAL_BUG,
      });
      setState((prev) => ({ ...(prev || {}), quest: res.quest }));
      setNotice('Quest created. Open PatchQuest panel to check off steps.');
    } catch (err) {
      setError(err?.message || 'Failed to create QA Quest.');
    } finally {
      setBusy('');
    }
  };

  const handleDraftSpec = async () => {
    setBusy('draft');
    setError(null);
    setNotice(null);
    try {
      const res = await invoke('createDraftSpec');
      setState((prev) => ({ ...(prev || {}), verdict: res.verdict }));
      setNotice(`Created Confluence draft: ${res?.page?.title || 'Spec Draft'}`);
    } catch (err) {
      setError(err?.message || 'Failed to create Confluence draft spec.');
    } finally {
      setBusy('');
    }
  };

  if (loading) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="small" />
        <Text size="small">Loading PatchQuest...</Text>
      </Inline>
    );
  }

  const verdictRecord = state?.verdict;
  const quest = state?.quest;
  const verdictMeta = verdictRecord ? VERDICT_META[verdictRecord.verdict] : null;
  const topCite = verdictRecord?.citations?.[0] || null;
  const steps = Array.isArray(quest?.steps) ? quest.steps : [];
  const doneCount = steps.filter((s) => s.done).length;
  const canCreateQuest =
    verdictRecord &&
    verdictRecord.verdict !== VERDICTS.WORKING_AS_INTENDED &&
    !quest;

  return (
    <Stack space="space.150">
      {error ? (
        <SectionMessage appearance="error">
          <Text size="small">{error}</Text>
        </SectionMessage>
      ) : null}

      {notice ? (
        <SectionMessage appearance="success">
          <Text size="small">{notice}</Text>
        </SectionMessage>
      ) : null}

      <Box xcss={boxStyle}>
        <Stack space="space.100">
          <Inline space="space.075" alignBlock="center" shouldWrap>
            <Text size="small" weight="bold">
              Verdict:
            </Text>
            {verdictMeta ? (
              <Lozenge appearance={verdictMeta.appearance} isBold>
                {verdictMeta.label}
              </Lozenge>
            ) : (
              <Lozenge appearance="default">Untriaged</Lozenge>
            )}
            {verdictRecord?.autoJudged ? (
              <Lozenge appearance="discovery">Auto-triaged</Lozenge>
            ) : null}
          </Inline>

          {verdictRecord?.rationale ? (
            <Text size="small" color="color.text.subtle">
              {verdictRecord.rationale}
            </Text>
          ) : (
            <Text size="small" color="color.text.subtle">
              Run Bug Court to compare this issue against Confluence specs.
            </Text>
          )}

          {topCite?.url ? (
            <Text size="small">
              Spec:{' '}
              <Link href={topCite.url} openNewTab>
                {topCite.title || 'Confluence Spec'}
              </Link>
            </Text>
          ) : null}

          <Inline space="space.075" alignBlock="center" shouldWrap>
            <Text size="small" weight="bold">
              Quest:
            </Text>
            {quest ? (
              <Lozenge
                appearance={quest.status === QUEST_STATUS.VERIFIED ? 'success' : 'inprogress'}
                isBold
              >
                {quest.status === QUEST_STATUS.VERIFIED
                  ? `VERIFIED (${doneCount}/${steps.length})`
                  : `OPEN (${doneCount}/${steps.length})`}
              </Lozenge>
            ) : (
              <Lozenge appearance="default">None</Lozenge>
            )}
          </Inline>

          <Inline space="space.075" shouldWrap>
            <Button
              appearance="primary"
              iconBefore="search"
              isDisabled={Boolean(busy)}
              onClick={handleRunTrial}
            >
              {busy === 'trial' ? 'Checking...' : 'Run Spec Check'}
            </Button>
            {canCreateQuest ? (
              <Button
                appearance="warning"
                iconBefore="task"
                isDisabled={Boolean(busy)}
                onClick={handleCreateQuest}
              >
                {busy === 'quest' ? 'Creating...' : 'Create Quest'}
              </Button>
            ) : null}
            {verdictRecord?.verdict === VERDICTS.DESIGN_GAP ? (
              <Button
                appearance="default"
                iconBefore="document"
                isDisabled={Boolean(busy)}
                onClick={handleDraftSpec}
              >
                {busy === 'draft' ? 'Drafting...' : 'Draft Spec'}
              </Button>
            ) : null}
          </Inline>
        </Stack>
      </Box>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <IssueContextApp />
  </React.StrictMode>
);
