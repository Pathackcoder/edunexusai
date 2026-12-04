import React from 'react';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { ChartTable } from '../../../components/charts/Charts';
import { CATEGORY_COLORS, DonutChart } from '../../../components/analytics/charts';
import { Panel } from '../../../components/analytics/parts';
import { formatNumber, formatPercent } from '../../../components/analytics/format.js';
import { BROWSER_LABELS, OS_LABELS } from '../../../../../shared/analyticsAgent.js';

export const BROWSER_INFO = "Which browser each visit used, worked out in the browser itself; only the category is stored, never the browser's full identification string. Shares are of the visits whose browser was measured. Visits from before browsers were measured have no browser on record: they are left out of this chart (never guessed) and still count in the visit total.";
export const OS_INFO = 'Which operating system each visit came from, detected separately from the browser (an iPad that presents itself as a Mac is counted as iOS / iPadOS). Only the category is stored. Shares are of the visits whose system was measured; visits from before systems were measured are left out of this chart (never guessed) and still count in the visit total.';
const KINDS = {
  browser: { title: 'Usage by Browser', column: 'Browser', labels: BROWSER_LABELS, thing: 'browser', things: 'browsers' },
  os: { title: 'Usage by Operating System', column: 'Operating system', labels: OS_LABELS, thing: 'system', things: 'operating systems' },
};
const visits = (count) => `${formatNumber(count)} ${count === 1 ? 'visit' : 'visits'}`;

/**
 * Why the chart's total can be lower than the period's visits: visits from before the browser and system were measured
 * are left out (their category was never stored and is not guessed). Null when every visit is in the chart.
 */
export function coverageNote(kind, split) {
  if (!(split?.notRecorded > 0)) return null;
  const { thing, things } = KINDS[kind];
  if (!split.classified) return `${split.total === 1 ? 'The only visit' : `All ${visits(split.total)}`} in this period took place before ${things} were measured, so no ${thing} was recorded and none is guessed.`;
  return `Based on ${formatNumber(split.classified)} of ${visits(split.total)}. The other ${formatNumber(split.notRecorded)} took place before ${things} were measured, so no ${thing} was recorded for ${split.notRecorded === 1 ? 'it' : 'them'} and none is guessed.`;
}

/** Visits by browser or by operating system: a donut of the measured visits with its legend (counts and shares), and a table view. */
export function UsageSplitPanel({ kind, split, info, emptyText = 'No visits recorded in this period.' }) {
  const { title, column, labels, things } = KINDS[kind];
  const rows = split.rows.map((row) => ({ key: row.key, label: labels[row.key] ?? row.key, value: row.visits, share: row.share, color: CATEGORY_COLORS[row.key] }));
  const note = coverageNote(kind, split);
  return (
    <Panel period title={title} subtitle="Share of visits" info={info}
      table={<ChartTable columns={[{ key: 'label', label: column }, { key: 'visits', label: 'Visits' }, { key: 'share', label: 'Share' }]} rows={rows.filter((row) => row.value > 0).map((row) => ({ label: row.label, visits: formatNumber(row.value), share: formatPercent(row.share) }))} />}>
      <Stack spacing={1} sx={{ height: '100%' }}>
        {split.classified > 0
          ? <DonutChart rows={rows} total={split.classified} ariaLabel={`${title}: share of ${visits(split.classified)}`} formatShare={formatPercent} />
          : (
            <Stack alignItems="center" justifyContent="center" sx={{ py: 5, px: 2, textAlign: 'center', flexGrow: 1 }}>
              <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 320 }}>{split.total > 0 ? `No ${things} were measured in this period.` : emptyText}</Typography>
            </Stack>
          )}
        {note && <Typography variant="caption" color="text.secondary">{note}</Typography>}
      </Stack>
    </Panel>
  );
}

export default UsageSplitPanel;
