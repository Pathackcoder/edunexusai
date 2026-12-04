/**
 * Phone-only layout helpers (below the `sm` breakpoint). Each returns styles scoped to the phone media query, so
 * adding one to an `sx` array never changes how a page looks from `sm` up (tablets, laptops and desktops).
 */

/** A row of MUI Tabs that wraps into pills on phones instead of scrolling sideways. */
export const phoneWrapTabsSx = (theme) => ({
  [theme.breakpoints.down('sm')]: {
    minHeight: 0,
    '& .MuiTabs-scroller': { overflow: 'visible !important', whiteSpace: 'normal' },
    '& .MuiTabs-flexContainer': { flexWrap: 'wrap', gap: 0.75, pb: 1.25 },
    '& .MuiTabs-scrollButtons': { display: 'none' },
    '& .MuiTabs-indicator': { display: 'none' },
    '& .MuiTab-root': {
      minHeight: 36,
      minWidth: 0,
      py: 0.75,
      px: 1.5,
      borderRadius: 999,
      border: `1px solid ${theme.palette.divider}`,
      fontSize: '0.8125rem',
      lineHeight: 1.3,
    },
    '& .MuiTab-root.Mui-selected': { bgcolor: theme.palette.primary.main, borderColor: theme.palette.primary.main, color: theme.palette.primary.contrastText },
    '& .MuiTab-root.Mui-selected .MuiBox-root, & .MuiTab-root.Mui-selected span': { color: 'inherit' },
  },
});

export default phoneWrapTabsSx;

/** The phone media query as a plain key, for components whose `sx` prop only takes an object (the theme uses MUI's default breakpoints). */
export const PHONE = '@media (max-width:599.95px)';

/**
 * A FilterChips group as a full-width grid of equal segments on phones (no ragged wrapping), e.g.
 * <FilterChips sx={phoneSegmentedSx(4)} …/>. `columns` = segments per row.
 */
export const phoneSegmentedSx = (columns) => ({
  [PHONE]: {
    width: '100%',
    display: 'grid',
    gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
    gap: '4px',
    '& > *': { justifyContent: 'center', minWidth: 0, px: 1, overflow: 'hidden', textOverflow: 'ellipsis' },
  },
});
