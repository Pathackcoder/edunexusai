import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import InputBase from '@mui/material/InputBase';
import IconButton from '@mui/material/IconButton';
import CircularProgress from '@mui/material/CircularProgress';
import { alpha } from '@mui/material/styles';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import WebOutlinedIcon from '@mui/icons-material/WebOutlined';
import PersonOutlineRoundedIcon from '@mui/icons-material/PersonOutlineRounded';
import MenuBookOutlinedIcon from '@mui/icons-material/MenuBookOutlined';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import CampaignOutlinedIcon from '@mui/icons-material/CampaignOutlined';
import ManageAccountsOutlinedIcon from '@mui/icons-material/ManageAccountsOutlined';
import SupportAgentOutlinedIcon from '@mui/icons-material/SupportAgentOutlined';
import { useAuth } from '../../context/AuthContext';
import { useCmsNavPages } from '../cms/useCmsNavPages';
import { buildNavGroups } from '../../layouts/navigation';
import { ANALYTICS_SECTIONS } from '../../pages/admin/analytics/sections.js';
import { searchApi } from '../../services/api';
import { trackFeature, trackNav } from '../../analytics/index.js';
import { SEARCH_KIND, buildPageCatalog, combineGroups, highlightParts, searchPages } from './searchCatalog';

export const SEARCH_DEBOUNCE_MS = 250;
export const MIN_RECORD_QUERY = 2;
const TYPE_ICON = { page: WebOutlinedIcon, person: PersonOutlineRoundedIcon, course: MenuBookOutlinedIcon, event: EventOutlinedIcon, announcement: CampaignOutlinedIcon, user: ManageAccountsOutlinedIcon, ticket: SupportAgentOutlinedIcon };

/** Text with the parts matching the query highlighted. */
export function Highlight({ text, query }) {
  return highlightParts(text, query).map((part, index) => (part.match
    ? <Box key={index} component="mark" sx={{ bgcolor: (theme) => alpha(theme.palette.primary.main, 0.14), color: 'inherit', fontWeight: 700, borderRadius: 0.5, px: 0.125 }}>{part.text}</Box>
    : <React.Fragment key={index}>{part.text}</React.Fragment>));
}

/**
 * The portal's global search: pages and features (matched instantly from this person's own navigation) and records
 * (people, courses, announcements, calendar events, and for administrators accounts and tickets) from GET /search,
 * which applies the server's access rules. One component for every persona; `variant="overlay"` is the phone layout.
 */
export function GlobalSearch({ variant = 'inline', autoFocus = false, onNavigate }) {
  const { user, isAdmin, isFaculty, can, canIn, contexts, workspaces } = useAuth();
  const cmsPages = useCmsNavPages();
  const navigate = useNavigate();
  const listId = useId();
  const containerRef = useRef(null);
  const listRef = useRef(null);
  const [term, setTerm] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [records, setRecords] = useState({ status: 'idle', query: '', groups: [], unavailable: [] });

  const query = term.trim();
  const canViewAnalytics = (user?.permissions ?? []).includes('analytics.view');
  const catalog = useMemo(() => {
    const nav = buildNavGroups({ isAdmin, isFaculty, can, canIn, contexts: (contexts ?? []).map((c) => c.key), workspaces, unreadCount: 0, cmsPages });
    return buildPageCatalog({ ...nav, isAdmin, canViewAnalytics, analyticsSections: ANALYTICS_SECTIONS });
  }, [isAdmin, isFaculty, can, canIn, contexts, workspaces, cmsPages, canViewAnalytics]);

  // Records: debounced, at least two characters, and an earlier request is cancelled when the text changes.
  useEffect(() => {
    if (query.length < MIN_RECORD_QUERY) {
      setRecords({ status: 'idle', query: '', groups: [], unavailable: [] });
      return undefined;
    }
    const controller = new AbortController();
    setRecords((current) => ({ ...current, status: 'loading' }));
    const timer = setTimeout(async () => {
      try {
        const result = await searchApi.search(query, { signal: controller.signal });
        setRecords({ status: 'ok', query, groups: result?.groups ?? [], unavailable: result?.unavailable ?? [] });
      } catch (error) {
        if (error?.name === 'AbortError' || controller.signal.aborted) return;
        setRecords({ status: 'error', query, groups: [], unavailable: [] });
      }
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const pageGroups = useMemo(() => (query ? searchPages(catalog, query) : []), [catalog, query]);
  const recordGroups = records.query === query ? records.groups : [];
  const groups = combineGroups(pageGroups, recordGroups);
  const results = groups.flatMap((group) => group.results);
  const peopleFound = recordGroups.some((group) => group.key === 'people');
  const options = peopleFound
    ? [...results, { id: 'all-people', type: 'person', kind: 'SEE_ALL', title: `See everyone matching “${query}” in People Search`, path: `/campus/people?q=${encodeURIComponent(query)}`, index: results.length }]
    : results;
  const loading = records.status === 'loading' || (query.length >= MIN_RECORD_QUERY && records.query !== query && records.status !== 'error');
  const showPanel = open && query.length > 0;

  useEffect(() => { setActive(-1); }, [query]);
  useEffect(() => {
    if (active < 0) return;
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView?.({ block: 'nearest' });
  }, [active]);
  useEffect(() => {
    const close = (event) => { if (containerRef.current && !containerRef.current.contains(event.target)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const select = (option) => {
    if (!option) return;
    // Analytics keeps only the kind of result and the page it leads to, never the search text.
    trackFeature('search.result_selected', option.kind ?? SEARCH_KIND[option.type] ?? 'QUICK_NAV');
    trackNav(option.path.split('?')[0], 'SEARCH');
    setOpen(false);
    setTerm('');
    navigate(option.path);
    onNavigate?.();
  };

  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!options.length) return;
      event.preventDefault();
      setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive((current) => (current + step + options.length + (current < 0 && step < 0 ? 1 : 0)) % options.length);
    } else if (event.key === 'Enter') {
      if (!query) return;
      event.preventDefault();
      select(options[active >= 0 ? active : 0]);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      if (open && query) setOpen(false);
      else setTerm('');
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  const overlay = variant === 'overlay';
  const optionRow = (option) => {
    const Icon = TYPE_ICON[option.type] ?? WebOutlinedIcon;
    const selected = option.index === active;
    const secondary = option.breadcrumb ?? option.subtitle;
    return (
      <Box
        key={option.id}
        id={`${listId}-opt-${option.index}`}
        data-index={option.index}
        role="option"
        aria-selected={selected}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => select(option)}
        onMouseMove={() => { if (!selected) setActive(option.index); }}
        sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 1.25, py: 0.875, borderRadius: 2, cursor: 'pointer', bgcolor: selected ? 'action.hover' : 'transparent', outline: selected ? (theme) => `1px solid ${alpha(theme.palette.primary.main, 0.25)}` : 'none' }}
      >
        <Box sx={{ width: 28, height: 28, borderRadius: 1.5, display: 'grid', placeItems: 'center', flexShrink: 0, bgcolor: (theme) => alpha(theme.palette.primary.main, 0.08), color: 'primary.main' }}>
          <Icon sx={{ fontSize: 16 }} />
        </Box>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: 600, lineHeight: 1.3 }} noWrap><Highlight text={option.title} query={option.kind === 'SEE_ALL' ? '' : query} /></Typography>
          {secondary && <Typography variant="caption" color="text.secondary" component="div" noWrap><Highlight text={secondary} query={query} /></Typography>}
        </Box>
        {option.badge && <Typography variant="caption" sx={{ textTransform: 'capitalize', color: 'text.secondary', border: 1, borderColor: 'divider', borderRadius: 1, px: 0.75, flexShrink: 0 }}>{option.badge}</Typography>}
        <ArrowForwardRoundedIcon sx={{ fontSize: 15, color: selected ? 'primary.main' : 'grey.400', flexShrink: 0 }} />
      </Box>
    );
  };

  const nothing = !results.length && !loading && (query.length < MIN_RECORD_QUERY || records.status !== 'idle');
  const panel = showPanel && (
    <Paper
      ref={listRef}
      sx={overlay
        ? { mt: 1.5, border: 1, borderColor: 'divider', borderRadius: 3, maxHeight: 'calc(100dvh - 140px)', overflowY: 'auto' }
        : { position: 'absolute', top: 'calc(100% + 8px)', left: 0, width: { sm: 440, md: 520 }, maxWidth: 'calc(100vw - 32px)', border: 1, borderColor: 'divider', borderRadius: 3.5, boxShadow: 5, zIndex: (theme) => theme.zIndex.modal, maxHeight: 'min(560px, calc(100vh - 120px))', overflowY: 'auto' }}
    >
      <Box id={listId} role="listbox" aria-label="Search results" sx={{ p: 1 }}>
        {groups.map((group) => (
          <Box key={group.key} role="group" aria-labelledby={`${listId}-${group.key}`} sx={{ '& + &': { mt: 0.75, pt: 0.75, borderTop: 1, borderColor: 'divider' } }}>
            <Typography id={`${listId}-${group.key}`} variant="overline" component="div" sx={{ px: 1.25, py: 0.25, color: 'text.secondary', lineHeight: 1.8 }}>{group.label}</Typography>
            {group.results.map(optionRow)}
          </Box>
        ))}
        {peopleFound && <Box sx={{ mt: 0.75, pt: 0.75, borderTop: 1, borderColor: 'divider' }}>{optionRow(options[options.length - 1])}</Box>}

        {loading && (
          <Stack direction="row" alignItems="center" spacing={1} role="status" sx={{ px: 1.25, py: 1, color: 'text.secondary' }}>
            <CircularProgress size={14} />
            <Typography variant="caption">Searching people and records…</Typography>
          </Stack>
        )}
        {query.length < MIN_RECORD_QUERY && (
          <Typography variant="caption" color="text.secondary" component="p" sx={{ px: 1.25, py: 0.75, m: 0 }}>Type at least {MIN_RECORD_QUERY} characters to search people and records.</Typography>
        )}
        {records.status === 'error' && records.query === query && (
          <Typography variant="caption" color="error.main" component="p" role="alert" sx={{ px: 1.25, py: 0.75, m: 0 }}>People and records could not be searched just now. Pages are still listed; try again in a moment.</Typography>
        )}
        {records.status === 'ok' && records.query === query && records.unavailable.length > 0 && (
          <Typography variant="caption" color="text.secondary" component="p" sx={{ px: 1.25, py: 0.75, m: 0 }}>Not searched just now (unavailable): {records.unavailable.map((source) => source.label).join(', ')}.</Typography>
        )}
        {nothing && (
          <Box sx={{ py: 3, px: 2, textAlign: 'center' }} role="status">
            <Typography variant="body2" sx={{ fontWeight: 600 }}>No results for “{query}”</Typography>
            <Typography variant="caption" color="text.secondary">Try a page name, a course code or a person's name.</Typography>
          </Box>
        )}
      </Box>
    </Paper>
  );

  return (
    <Box ref={containerRef} sx={{ position: 'relative', width: '100%', maxWidth: overlay ? 'none' : 400 }}>
      <Box
        sx={(theme) => ({
          display: 'flex', alignItems: 'center', gap: 1, height: overlay ? 44 : 34, px: 1.5, borderRadius: 2.5, bgcolor: 'background.paper', border: 1,
          borderColor: showPanel ? 'primary.main' : 'divider',
          boxShadow: showPanel ? `0 0 0 4px ${alpha(theme.palette.primary.main, 0.12)}` : theme.shadows[1],
          transition: 'border-color 160ms ease, box-shadow 160ms ease',
          '&:hover': { borderColor: showPanel ? 'primary.main' : 'grey.300' },
        })}
      >
        <SearchRoundedIcon sx={{ fontSize: 19, color: 'grey.500' }} />
        <InputBase
          autoFocus={autoFocus}
          placeholder="Search pages, people, courses…"
          value={term}
          onChange={(event) => { setTerm(event.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          inputProps={{
            role: 'combobox',
            'aria-label': 'Search the portal: pages, people, courses and more',
            'aria-expanded': Boolean(showPanel),
            'aria-controls': listId,
            'aria-autocomplete': 'list',
            'aria-activedescendant': showPanel && active >= 0 ? `${listId}-opt-${active}` : undefined,
            autoComplete: 'off',
            spellCheck: false,
          }}
          sx={{ flex: 1, fontSize: overlay ? '1rem' : '0.84375rem', '& input::placeholder': { color: 'grey.500', opacity: 1 } }}
        />
        {term && (
          <IconButton size="small" onClick={() => { setTerm(''); setOpen(false); }} aria-label="Clear search" sx={{ p: 0.5 }}>
            <CloseRoundedIcon sx={{ fontSize: 16 }} />
          </IconButton>
        )}
      </Box>
      {panel}
    </Box>
  );
}

export default GlobalSearch;
