import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Inline,
  Link,
  SectionMessage,
  Spinner,
  Stack,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { QUEST_STATUS } from '../shared/constants.js';
import { QuestCard } from './components/QuestCard.jsx';
import { VerdictCard } from './components/VerdictCard.jsx';

const IssuePanelApp = () => {
  const [state, setState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState('');
  const [selectedTab, setSelectedTab] = useState(0);
  const [warning, setWarning] = useState(null);
  const [banner, setBanner] = useState(null);
  const [draftSpecPage, setDraftSpecPage] = useState(null);
  const [error, setError] = useState(null);

  const loadState = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await invoke('getPanelState');
      setState(data);
    } catch (err) {
      setError(err?.message || 'Failed to load issue details.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const handleRunQuickCourt = async ({ judgeTone, postComment }) => {
    setBusyAction('quick-court');
    setError(null);
    setBanner(null);
    try {
      const res = await invoke('runQuickBugCourt', { judgeTone, postComment });
      setState({ issue: res.issue, verdict: res.verdict, quest: res.quest });
      setWarning(res.warning || null);
      setBanner('Spec check completed.');
    } catch (err) {
      setError(err?.message || 'Failed to run Bug Court check.');
    } finally {
      setBusyAction('');
    }
  };

  const handleSaveVerdict = async ({ verdict, rationale, judgeTone, postComment }) => {
    setBusyAction('save-verdict');
    setError(null);
    setBanner(null);
    try {
      const res = await invoke('saveVerdict', { verdict, rationale, judgeTone, postComment });
      setState((prev) => ({ ...(prev || {}), verdict: res.verdict }));
      setBanner(
        res.commentPosted
          ? 'Verdict saved and posted to Jira comments.'
          : 'Verdict saved.'
      );
    } catch (err) {
      setError(err?.message || 'Failed to save verdict.');
    } finally {
      setBusyAction('');
    }
  };

  const handlePostComment = async ({ judgeTone }) => {
    setBusyAction('post-comment');
    setError(null);
    setBanner(null);
    try {
      const res = await invoke('postVerdictComment', { judgeTone });
      setState((prev) => ({ ...(prev || {}), verdict: res.verdict }));
      setBanner('Verdict posted to Jira comments.');
    } catch (err) {
      setError(err?.message || 'Failed to post Jira comment.');
    } finally {
      setBusyAction('');
    }
  };

  const handleCreateQuest = async (verdict) => {
    setBusyAction('create-quest');
    setError(null);
    setBanner(null);
    try {
      const res = await invoke('createQuest', { verdict });
      setState((prev) => ({ ...(prev || {}), quest: res.quest }));
      setSelectedTab(1);
      setBanner('QA Quest created.');
    } catch (err) {
      setError(err?.message || 'Failed to create QA Quest.');
    } finally {
      setBusyAction('');
    }
  };

  const handleToggleStep = async (stepId, done) => {
    setBusyAction('toggle-step');
    setError(null);
    try {
      const res = await invoke('toggleQuestStep', { stepId, done });
      setState((prev) => ({ ...(prev || {}), quest: res.quest }));
    } catch (err) {
      setError(err?.message || 'Failed to update checklist step.');
    } finally {
      setBusyAction('');
    }
  };

  const handleAddStep = async (text) => {
    setBusyAction('add-step');
    setError(null);
    try {
      const res = await invoke('addQuestStep', { text });
      setState((prev) => ({ ...(prev || {}), quest: res.quest }));
    } catch (err) {
      setError(err?.message || 'Failed to add verification step.');
    } finally {
      setBusyAction('');
    }
  };

  const handleCompleteQuest = async () => {
    setBusyAction('complete-quest');
    setError(null);
    setBanner(null);
    try {
      const res = await invoke('completeQuest');
      setState((prev) => ({ ...(prev || {}), quest: res.quest }));
      setBanner('Quest verified and logged to Jira comments.');
    } catch (err) {
      setError(err?.message || 'Failed to complete QA Quest.');
    } finally {
      setBusyAction('');
    }
  };

  const handleCreateDraftSpec = async () => {
    setBusyAction('draft-spec');
    setError(null);
    setBanner(null);
    setDraftSpecPage(null);
    try {
      const res = await invoke('createDraftSpec');
      setState((prev) => ({ ...(prev || {}), verdict: res.verdict }));
      setDraftSpecPage(res.page || null);
      setBanner('Draft spec created in Confluence and attached as evidence.');
    } catch (err) {
      setError(err?.message || 'Failed to create draft spec page in Confluence.');
    } finally {
      setBusyAction('');
    }
  };

  if (loading) {
    return (
      <Inline space="space.100" alignBlock="center">
        <Spinner size="medium" />
        <Text>Loading PatchQuest...</Text>
      </Inline>
    );
  }

  const quest = state?.quest;
  const questLabel = quest
    ? quest.status === QUEST_STATUS.VERIFIED
      ? 'Quest Board (Verified)'
      : 'Quest Board (Open)'
    : 'Quest Board';

  return (
    <Stack space="space.200">
      {error ? (
        <SectionMessage appearance="error" title="Error">
          <Text>{error}</Text>
        </SectionMessage>
      ) : null}

      {banner ? (
        <SectionMessage appearance="success" title="Updated">
          <Stack space="space.050">
            <Text>{banner}</Text>
            {draftSpecPage?.url ? (
              <Link href={draftSpecPage.url} openNewTab>
                {`Open Confluence Spec: ${draftSpecPage.title}`}
              </Link>
            ) : null}
          </Stack>
        </SectionMessage>
      ) : null}

      <Tabs
        id="patchquest-issue-tabs"
        selected={selectedTab}
        onChange={(index) => setSelectedTab(index)}
      >
        <TabList>
          <Tab>Bug Court</Tab>
          <Tab>{questLabel}</Tab>
        </TabList>
        <TabPanel>
          <VerdictCard
            verdictRecord={state?.verdict}
            quest={quest}
            warning={warning}
            busyAction={busyAction}
            onRunQuickCourt={handleRunQuickCourt}
            onSaveVerdict={handleSaveVerdict}
            onPostComment={handlePostComment}
            onConvertQuest={handleCreateQuest}
            onCreateDraftSpec={handleCreateDraftSpec}
          />
        </TabPanel>
        <TabPanel>
          <QuestCard
            verdictRecord={state?.verdict}
            quest={quest}
            busyAction={busyAction}
            onCreateQuest={handleCreateQuest}
            onToggleStep={handleToggleStep}
            onAddStep={handleAddStep}
            onCompleteQuest={handleCompleteQuest}
          />
        </TabPanel>
      </Tabs>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <IssuePanelApp />
  </React.StrictMode>
);
