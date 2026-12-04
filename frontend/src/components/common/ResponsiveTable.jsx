import React, { forwardRef, useCallback, useLayoutEffect, useRef } from 'react';
import TableContainer from '@mui/material/TableContainer';

/**
 * A TableContainer that shows its table as stacked cards on phones (below the `sm` breakpoint), so no table ever
 * needs sideways scrolling there. From `sm` up nothing changes: the styles below apply only inside the phone media
 * query, and the only other effect is a `data-label` attribute on each body cell.
 *
 * On a phone each row becomes a card:
 *  - the first cell shown is the card's title (no label);
 *  - every other cell is a "label  value" line, the label taken from that column's heading;
 *  - a cell whose column has no heading, or is headed "Actions", becomes the card's footer;
 *  - a cell spanning the whole row (an empty-state message) is shown as is.
 * A cell can opt out of the title role with data-mobile="field", or be shown full width with data-mobile="block".
 * A column whose heading is hidden at the current width (display: none) stays hidden in the cards too.
 * `flush`: the table already sits inside a padded card, so the phone cards get no extra side padding.
 * `layout="tiles"`: for rows of short values (counts, statuses, dates): the fields sit in a small grid, each label
 * above its value, so a card stays compact.
 */
const labelCells = (root) => {
  for (const table of root.querySelectorAll('table')) {
    const headRows = table.tHead?.rows;
    const headings = [];
    const hidden = [];
    if (headRows?.length) {
      for (const cell of headRows[headRows.length - 1].cells) {
        const raw = (cell.getAttribute('data-label') ?? cell.textContent ?? '').trim();
        // A column headed just "Actions" is row actions: shown as the card footer, like a column without a heading.
        const text = /^actions?$/i.test(raw) ? '' : raw;
        const none = window.getComputedStyle(cell).display === 'none';
        for (let i = 0; i < (cell.colSpan || 1); i += 1) { headings.push(text); hidden.push(none); }
      }
    }
    for (const body of table.tBodies) {
      for (const row of body.rows) {
        let column = 0;
        let titled = false;
        for (const cell of row.cells) {
          const span = cell.colSpan || 1;
          if (span >= Math.max(2, headings.length)) cell.setAttribute('data-span', 'all');
          const text = headings[column] ?? '';
          if (cell.getAttribute('data-label') !== text) cell.setAttribute('data-label', text);
          const isHidden = hidden[column] && span === 1;
          if (isHidden) cell.setAttribute('data-hidden', '');
          else cell.removeAttribute('data-hidden');
          // The card title: the first cell still shown (unless it opted out).
          if (!titled && !isHidden && cell.getAttribute('data-mobile') !== 'field') { titled = true; cell.setAttribute('data-title', ''); }
          else cell.removeAttribute('data-title');
          column += span;
        }
      }
    }
  }
};

// Pixel strings on purpose: in sx, numbers up to 1 mean percentages (width: 1 is 100%).
const visuallyHidden = { position: 'absolute', width: '1px', height: '1px', p: 0, m: '-1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', clipPath: 'inset(50%)', whiteSpace: 'nowrap', border: 0 };

export const stackedTableSx = (theme) => ({
  [theme.breakpoints.down('sm')]: {
    overflow: 'visible !important',
    maxHeight: 'none !important',
    '& table, & tbody': { display: 'block', width: '100%', minWidth: '0 !important' },
    '& thead': visuallyHidden,
    '& tbody tr': {
      display: 'block',
      px: 2,
      py: 1.5,
      borderBottom: `1px solid ${theme.palette.divider}`,
      '&:last-of-type': { borderBottom: 0 },
    },
    '& tbody td': {
      display: 'grid',
      gridTemplateColumns: 'minmax(5.5rem, 36%) minmax(0, 1fr)',
      columnGap: 1.5,
      alignItems: 'center',
      border: 0,
      px: 0,
      py: 0.5,
      width: 'auto !important',
      minWidth: '0 !important',
      maxWidth: 'none !important',
      textAlign: 'left !important',
      whiteSpace: 'normal !important',
      overflowWrap: 'anywhere',
      // The label sits in the first column across all of the cell's lines; the cell's content stacks in the second.
      '&::before': {
        content: 'attr(data-label)',
        gridColumn: 1,
        gridRow: 'span 12',
        alignSelf: 'start',
        pt: '2px',
        fontSize: '0.6875rem',
        fontWeight: 600,
        letterSpacing: '0.04em',
        textTransform: 'uppercase',
        fontFamily: theme.typography.fontFamily,
        fontStyle: 'normal',
        color: theme.palette.text.secondary,
        lineHeight: 1.5,
      },
      '& > *': { gridColumn: 2, minWidth: 0, justifySelf: 'start', maxWidth: '100%' },
      '& .MuiStack-root': { justifyContent: 'flex-start' },
      '& *': { textAlign: 'left' },
      // Status chips wrap instead of being cut off with an ellipsis.
      '& .MuiChip-root': { height: 'auto', minHeight: 24 },
      '& .MuiChip-label': { whiteSpace: 'normal', overflowWrap: 'anywhere', py: '2px' },
    },
    '& tbody td[data-hidden]': { display: 'none !important' },
    // Title cell: first cell of the row.
    '& tbody td[data-title]': {
      display: 'block',
      pt: 0,
      pb: 0.75,
      fontWeight: 600,
      fontSize: '0.875rem',
      '&::before': { display: 'none' },
    },
    // Row actions (a column without a heading): the card footer.
    '& tbody td[data-label=""]:not([data-title]), & tbody td[data-mobile="block"]': {
      display: 'block',
      pt: 1,
      '&::before': { display: 'none' },
      '& > *': { maxWidth: '100%' },
    },
    '& tbody td[data-label=""]:not([data-title])': {
      mt: 0.75,
      borderTop: `1px dashed ${theme.palette.divider}`,
      '& .MuiStack-root, & > div': { justifyContent: 'flex-start' },
    },
    '& tbody td[data-span="all"]': { display: 'block', '&::before': { display: 'none' } },
  },
});

const flushSx = (theme) => ({ [theme.breakpoints.down('sm')]: { '& tbody tr': { px: 0 } } });

const tilesSx = (theme) => ({
  [theme.breakpoints.down('sm')]: {
    '& tbody tr': { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(6.25rem, 1fr))', columnGap: 1.5, rowGap: 1 },
    '& tbody td': { display: 'block', py: 0, '&::before': { display: 'block', mb: 0.25 } },
    '& tbody td[data-title], & tbody td[data-label=""], & tbody td[data-mobile="block"], & tbody td[data-span="all"]': { gridColumn: '1 / -1' },
    '& tbody td[data-title]': { pb: 0 },
    '& tbody td[data-label=""]:not([data-title])': { mt: 0 },
  },
});

export const ResponsiveTableContainer = forwardRef(function ResponsiveTableContainer({ sx, flush = false, layout = 'list', children, ...rest }, forwarded) {
  const local = useRef(null);
  const setRef = useCallback((node) => {
    local.current = node;
    if (typeof forwarded === 'function') forwarded(node);
    else if (forwarded) forwarded.current = node;
  }, [forwarded]);
  useLayoutEffect(() => {
    const node = local.current;
    if (!node) return undefined;
    labelCells(node);
    let frame = 0;
    const observer = new window.MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => labelCells(node));
    });
    observer.observe(node, { childList: true, subtree: true, characterData: true });
    // Which columns are hidden depends on the width.
    const onResize = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => labelCells(node)); };
    window.addEventListener('resize', onResize);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); window.removeEventListener('resize', onResize); };
  }, []);
  return (
    <TableContainer ref={setRef} sx={[...(Array.isArray(sx) ? sx : [sx]).filter(Boolean), stackedTableSx, ...(layout === 'tiles' ? [tilesSx] : []), ...(flush ? [flushSx] : [])]} {...rest}>
      {children}
    </TableContainer>
  );
});

export default ResponsiveTableContainer;
