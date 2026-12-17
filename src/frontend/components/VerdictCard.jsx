import React, { useEffect, useRef, useState } from 'react';
import {
  Box,
  Button,
  Heading,
  Inline,
  Link,
  Lozenge,
  SectionMessage,
  Select,
  Stack,
  Text,
  TextArea,
  Toggle,
  xcss,
} from '@forge/react';
import { VERDICTS, VERDICT_META } from '../../shared/constants.js';

const cardStyle = xcss({
  padding: 'space.200',
  backgroundColor: 'elevation.surface.sunken',
  borderRadius: 'border.radius',
});

const citationStyle = xcss({
  padding: 'space.100',
  backgroundColor: 'elevation.surface',
  borderRadius: 'border.radius',
});

const VERDICT_OPTIONS = [
  { label: VERDICT_META[VERDICTS.REAL_BUG].koLabel, value: VERDICTS.REAL_BUG },
  {
    label: VERDICT_META[VERDICTS.WORKING_AS_INTENDED].koLabel,
    value: VERDICTS.WORKING_AS_INTENDED,
  },
  { label: VERDICT_META[VERDICTS.DESIGN_GAP].koLabel, value: VERDICTS.DESIGN_GAP },
];

const SOURCE_LABELS = {
  'quick-scan': 'Quick scan',
  'auto-trigger': 'Auto-triage',
  'rovo-agent': 'Rovo Agent',
  'panel-manual': 'Manual override',
  'radar-triage': 'Radar scan',
};

const UTC_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatSourceLabel(source) {
  return SOURCE_LABELS[source] || source || 'Quick scan';
}

function formatUtcTimestamp(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return String(iso);
  }
  const month = UTC_MONTHS[date.getUTCMonth()];
  const day = date.getUTCDate();
  const hours = String(date.getUTCHours()).padStart(2, '0');
  const mins = String(date.getUTCMinutes()).padStart(2, '0');
  return `${month} ${day}, ${hours}:${mins} UTC`;
}

export function VerdictCard({
  verdictRecord,
  quest,
  warning,
  busyAction,
  onRunQuickCourt,
  onSaveVerdict,
  onPostComment,
  onConvertQuest,
  onCreateDraftSpec,
}) {
  const [judgeTone, setJudgeTone] = useState(
    verdictRecord?.judgeTone !== undefined ? Boolean(verdictRecord.judgeTone) : true
  );
  const [selectedVerdict, setSelectedVerdict] = useState(
    verdictRecord?.verdict || VERDICTS.REAL_BUG
  );
  const [rationaleDraft, setRationaleDraft] = useState(verdictRecord?.rationale || '');
  const [overrideOpen, setOverrideOpen] = useState(!verdictRecord);
  const prevHasVerdict = useRef(Boolean(verdictRecord));

  useEffect(() => {
    if (verdictRecord) {
      setJudgeTone(verdictRecord.judgeTone !== undefined ? Boolean(verdictRecord.judgeTone) : true);
      setSelectedVerdict(verdictRecord.verdict || VERDICTS.REAL_BUG);
      setRationaleDraft(verdictRecord.rationale || '');
      if (!prevHasVerdict.current) {
        setOverrideOpen(false);
      }
    }
    prevHasVerdict.current = Boolean(verdictRecord);
  }, [verdictRecord]);

  const activeMeta = verdictRecord ? VERDICT_META[verdictRecord.verdict] : null;
  const isBusy = Boolean(busyAction);
  const canConvertQuest =
    verdictRecord &&
    verdictRecord.verdict !== VERDICTS.WORKING_AS_INTENDED &&
    !quest;

  return (
    <Stack space="space.200">
      {warning ? (
        <SectionMessage appearance="warning" title="Confluence Connection">
          <Text>{warning}</Text>
        </SectionMessage>
      ) : null}

      <Box xcss={cardStyle}>
        <Stack space="space.150">
          <Inline spread="space-between" alignBlock="center" shouldWrap>
            <Inline space="space.100" alignBlock="center">
              <Heading size="small">Bug Court Verdict</Heading>
              {activeMeta ? (
                <Lozenge appearance={activeMeta.appearance} isBold>
                  {activeMeta.label}
                </Lozenge>
              ) : (
                <Lozenge appearance="default">Untriaged</Lozenge>
              )}
              {verdictRecord?.autoJudged ? (
                <Lozenge appearance="discovery">Auto-triaged</Lozenge>
              ) : null}
            </Inline>

            <Inline space="space.100" alignBlock="center">
              <Toggle
                id="judge-tone-toggle"
                label="Courtroom tone"
                isChecked={judgeTone}
                isDisabled={isBusy}
                onChange={(e) => setJudgeTone(Boolean(e?.target?.checked))}
              />
              <Text size="small">
                {judgeTone ? 'Courtroom tone' : 'Concise triage tone'}
              </Text>
            </Inline>
          </Inline>

          {verdictRecord ? (
            <Stack space="space.100">
              <Text>{verdictRecord.rationale || 'No rationale recorded.'}</Text>
              <Text size="small" color="color.text.subtlest">
                Source: {formatSourceLabel(verdictRecord.source)}
                {verdictRecord.lastCommentedAt
                  ? ` · Last comment: ${formatUtcTimestamp(verdictRecord.lastCommentedAt)}`
                  : ''}
              </Text>
            </Stack>
          ) : (
            <Text color="color.text.subtle">
              No verdict yet. Run a spec check or ask PatchQuest Bug Court Judge in Rovo Chat.
            </Text>
          )}

          <Inline space="space.100" shouldWrap>
            <Button
              appearance="primary"
              iconBefore="search"
              isDisabled={isBusy}
              onClick={() => onRunQuickCourt({ judgeTone, postComment: false })}
            >
              {busyAction === 'quick-court' ? 'Checking Specs...' : 'Run Spec Check'}
            </Button>
            {verdictRecord ? (
              <Button
                appearance="default"
                iconBefore="comment"
                isDisabled={isBusy}
                onClick={() => onPostComment({ judgeTone })}
              >
                {busyAction === 'post-comment' ? 'Posting...' : 'Post Comment'}
              </Button>
            ) : null}
            {canConvertQuest ? (
              <Button
                appearance="warning"
                iconBefore="task"
                isDisabled={isBusy}
                onClick={() => onConvertQuest(verdictRecord.verdict)}
              >
                {busyAction === 'create-quest' ? 'Creating...' : 'Create Quest'}
              </Button>
            ) : null}
            {verdictRecord?.verdict === VERDICTS.DESIGN_GAP ? (
              <Button
                appearance="default"
                iconBefore="document"
                isDisabled={isBusy}
                onClick={onCreateDraftSpec}
              >
                {busyAction === 'draft-spec' ? 'Drafting...' : 'Draft Spec'}
              </Button>
            ) : null}
          </Inline>
        </Stack>
      </Box>

      {verdictRecord?.citations?.length > 0 ? (
        <Box xcss={cardStyle}>
          <Stack space="space.100">
            <Text weight="bold">
              Cited Confluence Pages ({verdictRecord.citations.length})
            </Text>
            {verdictRecord.citations.map((cite, idx) => (
              <Box key={`${cite.title}-${idx}`} xcss={citationStyle}>
                <Stack space="space.050">
                  {cite.url ? (
                    <Link href={cite.url} openNewTab>
                      {cite.title || 'Confluence Spec'}
                    </Link>
                  ) : (
                    <Text weight="bold">{cite.title || 'Confluence Spec'}</Text>
                  )}
                  {cite.excerpt ? (
                    <Text size="small" color="color.text.subtle">
                      {cite.excerpt}
                    </Text>
                  ) : null}
                </Stack>
              </Box>
            ))}
          </Stack>
        </Box>
      ) : null}

      <Box xcss={cardStyle}>
        <Stack space="space.100">
          <Inline spread="space-between" alignBlock="center">
            <Text weight="bold">Manual Verdict Override</Text>
            <Button appearance="subtle" onClick={() => setOverrideOpen((v) => !v)}>
              {overrideOpen ? 'Hide' : 'Edit Verdict'}
            </Button>
          </Inline>
          {overrideOpen ? (
            <>
              <Select
                inputId="manual-verdict-select"
                options={VERDICT_OPTIONS}
                value={VERDICT_OPTIONS.find((o) => o.value === selectedVerdict) || VERDICT_OPTIONS[0]}
                isDisabled={isBusy}
                onChange={(opt) => {
                  if (opt?.value) setSelectedVerdict(opt.value);
                }}
              />
              <TextArea
                id="manual-rationale-input"
                placeholder="Enter adjudication rationale or spec notes..."
                value={rationaleDraft}
                isDisabled={isBusy}
                onChange={(e) => setRationaleDraft(e?.target?.value ?? '')}
              />
              <Inline space="space.100">
                <Button
                  appearance="subtle"
                  isDisabled={isBusy}
                  onClick={() =>
                    onSaveVerdict({
                      verdict: selectedVerdict,
                      rationale: rationaleDraft,
                      judgeTone,
                      postComment: false,
                    })
                  }
                >
                  {busyAction === 'save-verdict' ? 'Saving...' : 'Save Verdict'}
                </Button>
                <Button
                  appearance="default"
                  isDisabled={isBusy}
                  onClick={() =>
                    onSaveVerdict({
                      verdict: selectedVerdict,
                      rationale: rationaleDraft,
                      judgeTone,
                      postComment: true,
                    })
                  }
                >
                  Save &amp; Post Comment
                </Button>
              </Inline>
            </>
          ) : null}
        </Stack>
      </Box>
    </Stack>
  );
}
