import React, { useState } from 'react';
import {
  Box,
  Button,
  Checkbox,
  Heading,
  Inline,
  Lozenge,
  ProgressBar,
  SectionMessage,
  Stack,
  Text,
  Textfield,
  xcss,
} from '@forge/react';
import { QUEST_STATUS, VERDICTS, VERDICT_META } from '../../shared/constants.js';

const cardStyle = xcss({
  padding: 'space.200',
  backgroundColor: 'elevation.surface.sunken',
  borderRadius: 'border.radius',
});

export function QuestCard({
  verdictRecord,
  quest,
  busyAction,
  onCreateQuest,
  onToggleStep,
  onAddStep,
  onCompleteQuest,
}) {
  const [newStepText, setNewStepText] = useState('');
  const isBusy = Boolean(busyAction);

  if (!quest) {
    const verdict = verdictRecord?.verdict;
    const isBlocked = verdict === VERDICTS.WORKING_AS_INTENDED;

    return (
      <Box xcss={cardStyle}>
        <Stack space="space.150">
          <Heading size="small">Quest Board</Heading>
          {isBlocked ? (
            <SectionMessage appearance="information" title="No Quest Required">
              <Text>
                This issue matches the specification, so no QA verification quest is required.
              </Text>
            </SectionMessage>
          ) : (
            <Stack space="space.100">
              <Text color="color.text.subtle">
                Turn a Real Bug or Design Gap into a verification checklist. Completing the quest
                automatically logs the verified steps to Jira comments.
              </Text>
              <Inline space="space.100">
                <Button
                  appearance="primary"
                  iconBefore="task"
                  isDisabled={isBusy}
                  onClick={() => onCreateQuest(verdict || VERDICTS.REAL_BUG)}
                >
                  {busyAction === 'create-quest' ? 'Creating...' : 'Create Quest'}
                </Button>
              </Inline>
            </Stack>
          )}
        </Stack>
      </Box>
    );
  }

  const steps = Array.isArray(quest.steps) ? quest.steps : [];
  const doneCount = steps.filter((s) => s.done).length;
  const progressRatio = steps.length > 0 ? doneCount / steps.length : 0;
  const isVerified = quest.status === QUEST_STATUS.VERIFIED;
  const verdictMeta = VERDICT_META[quest.verdict];

  const handleAdd = async () => {
    const trimmed = newStepText.trim();
    if (!trimmed) return;
    await onAddStep(trimmed);
    setNewStepText('');
  };

  return (
    <Box xcss={cardStyle}>
      <Stack space="space.200">
        <Inline spread="space-between" alignBlock="center" shouldWrap>
          <Inline space="space.100" alignBlock="center">
            <Heading size="small">QA Quest</Heading>
            <Lozenge appearance={isVerified ? 'success' : 'inprogress'} isBold>
              {isVerified ? 'VERIFIED' : 'OPEN'}
            </Lozenge>
            {verdictMeta ? (
              <Lozenge appearance={verdictMeta.appearance}>{verdictMeta.label}</Lozenge>
            ) : null}
          </Inline>
          <Text size="small" weight="bold">
            {doneCount}/{steps.length} complete
          </Text>
        </Inline>

        <ProgressBar
          ariaLabel="QA Quest completion progress"
          value={progressRatio}
          appearance={isVerified || progressRatio === 1 ? 'success' : 'default'}
        />

        {isVerified ? (
          <SectionMessage appearance="success" title="Verified & Logged to Comments">
            <Text>
              Verified by {quest.verifiedBy || 'QA Reviewer'} · {quest.verifiedAt || '-'}
            </Text>
          </SectionMessage>
        ) : null}

        <Stack space="space.100">
          <Text weight="bold">Verification Checklist</Text>
          {steps.map((step) => (
            <Checkbox
              key={step.id}
              name={`quest-step-${step.id}`}
              label={step.text}
              isChecked={Boolean(step.done)}
              isDisabled={isBusy}
              onChange={(e) => onToggleStep(step.id, Boolean(e?.target?.checked))}
            />
          ))}
        </Stack>

        <Inline space="space.100" alignBlock="center">
          <Box>
            <Textfield
              id="new-quest-step-input"
              placeholder="Add verification step (e.g. Test mobile Safari)"
              value={newStepText}
              isDisabled={isBusy}
              onChange={(e) => setNewStepText(e?.target?.value ?? '')}
            />
          </Box>
          <Button
            appearance="default"
            iconBefore="add"
            isDisabled={isBusy || !newStepText.trim()}
            onClick={handleAdd}
          >
            Add Step
          </Button>
        </Inline>

        <Inline space="space.100">
          <Button
            appearance="primary"
            iconBefore="check"
            isDisabled={isBusy || steps.length === 0 || doneCount < steps.length}
            onClick={onCompleteQuest}
          >
            {busyAction === 'complete-quest'
              ? 'Logging...'
              : isVerified
              ? 'Re-log Verification'
              : 'Complete & Log'}
          </Button>
        </Inline>
      </Stack>
    </Box>
  );
}
