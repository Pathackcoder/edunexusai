import React, { useEffect, useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import IconButton from '@mui/material/IconButton';
import ButtonBase from '@mui/material/ButtonBase';
import Chip from '@mui/material/Chip';
import Popover from '@mui/material/Popover';
import Tooltip from '@mui/material/Tooltip';
import useMediaQuery from '@mui/material/useMediaQuery';
import { alpha, useTheme } from '@mui/material/styles';
import ChevronLeftRoundedIcon from '@mui/icons-material/ChevronLeftRounded';
import ChevronRightRoundedIcon from '@mui/icons-material/ChevronRightRounded';
import EventNoteOutlinedIcon from '@mui/icons-material/EventNoteOutlined';
import { getTone } from '../../theme/tones';
import { Button } from '../common/Button';
import { IconTile } from '../common/IconTile';
import {
  CALENDAR_FILTERS, MONTH_NAMES, categoryOf, eventsInMonth, eventsOnDate, formatDayLong, formatEventDates, monthCells,
  monthOf, nextEventAfter, sameMonth, shiftMonth,
} from './calendarModel';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MAX_IN_CELL = 2;

/**
 * Month view of the academic calendar with its agenda. Opens on the month of `focusDate` (a linked date) or of
 * `today` (the institution's date); Today returns to it. The grid and the agenda always show the same month and the
 * same category filter.
 */
export const CalendarGrid = ({ events, onSelectEvent, today, focusDate = null, timeZoneLabel = null }) => {
  const theme = useTheme();
  const compact = useMediaQuery(theme.breakpoints.down('sm'));
  const [view, setView] = useState(() => monthOf(focusDate ?? today));
  const [category, setCategory] = useState('all');
  const [dayMenu, setDayMenu] = useState(null); // { anchor, date }

  // A new linked date (e.g. chosen in the global search while this page is open) moves the view to it.
  useEffect(() => { if (focusDate) setView(monthOf(focusDate)); }, [focusDate]);

  const filtered = useMemo(() => (category === 'all' ? events : events.filter((event) => event.categoryKey === category)), [events, category]);
  const cells = monthCells(view);
  const agenda = eventsInMonth(filtered, view);
  const todayView = monthOf(today);
  const onTodayMonth = sameMonth(view, todayView);
  const monthLabel = `${MONTH_NAMES[view.month]} ${view.year}`;
  const next = agenda.length === 0 ? nextEventAfter(filtered, `${view.year}-${String(view.month + 1).padStart(2, '0')}-31`) : null;
  const colors = (key) => {
    const tone = getTone(theme, categoryOf(key).tone);
    return { text: tone.fg, bg: tone.bg, solid: tone.solid };
  };

  const eventChip = (event, date, after) => {
    const c = colors(event.categoryKey);
    const continues = event.endDate && String(event.date).slice(0, 10) !== date;
    return (
      <ButtonBase
        key={event.id}
        onClick={(e) => { e.stopPropagation(); onSelectEvent(event); after?.(); }}
        title={`${event.title} · ${formatEventDates(event)}`}
        sx={{
          display: 'block', width: '100%', px: 0.75, py: 0.25, borderRadius: 1.5, bgcolor: c.bg, color: c.text,
          borderLeft: `3px solid ${continues ? alpha(c.solid, 0.35) : c.solid}`,
          fontSize: '0.6875rem', fontWeight: 600, lineHeight: 1.5, textAlign: 'left', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
          '&:hover': { filter: 'brightness(0.97)' }, '&:focus-visible': { outline: `2px solid ${theme.palette.primary.main}`, outlineOffset: 1 },
        }}
      >
        {event.title}
      </ButtonBase>
    );
  };

  const dayEvents = dayMenu ? eventsOnDate(filtered, dayMenu.date) : [];

  return (
    <Stack spacing={2.5} sx={{ width: '100%' }}>
      {/* Navigation and category filters */}
      <Stack direction={{ xs: 'column', lg: 'row' }} alignItems={{ xs: 'flex-start', lg: 'center' }} justifyContent="space-between" spacing={2}>
        <Stack direction="row" alignItems="center" spacing={1.25}>
          <Stack direction="row" spacing={0.5}>
            <IconButton onClick={() => setView((current) => shiftMonth(current, -1))} aria-label={`Previous month (${MONTH_NAMES[shiftMonth(view, -1).month]})`} size="small" sx={{ border: 1, borderColor: 'divider', bgcolor: 'background.paper' }}>
              <ChevronLeftRoundedIcon fontSize="small" />
            </IconButton>
            <IconButton onClick={() => setView((current) => shiftMonth(current, 1))} aria-label={`Next month (${MONTH_NAMES[shiftMonth(view, 1).month]})`} size="small" sx={{ border: 1, borderColor: 'divider', bgcolor: 'background.paper' }}>
              <ChevronRightRoundedIcon fontSize="small" />
            </IconButton>
          </Stack>
          <Typography variant="h4" component="h2" aria-live="polite" sx={{ minWidth: { sm: 200 } }}>{monthLabel}</Typography>
          <Tooltip title={`Today is ${formatDayLong(today)}`}>
            <span>
              <Button size="sm" variant="outline" onClick={() => setView(todayView)} aria-label={`Go to today, ${formatDayLong(today)}`} disabled={onTodayMonth} aria-disabled={onTodayMonth}>Today</Button>
            </span>
          </Tooltip>
        </Stack>

        <Stack direction="row" useFlexGap flexWrap="wrap" spacing={0.75} role="group" aria-label="Filter by category">
          {CALENDAR_FILTERS.map((filter) => {
            const selected = category === filter.id;
            const tone = getTone(theme, filter.tone);
            return (
              <Chip
                key={filter.id}
                clickable
                onClick={() => setCategory(filter.id)}
                aria-pressed={selected}
                label={filter.label}
                icon={filter.id !== 'all' ? <Box component="span" sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: tone.solid }} /> : undefined}
                variant={selected ? 'filled' : 'outlined'}
                sx={{
                  height: 30,
                  ...(selected
                    ? { bgcolor: 'grey.900', color: '#fff', '&:hover': { bgcolor: 'grey.800' }, '& .MuiChip-icon': { ml: 1 } }
                    : { borderColor: 'divider', color: 'text.secondary', bgcolor: 'background.paper', '& .MuiChip-icon': { ml: 1 } }),
                }}
              />
            );
          })}
        </Stack>
      </Stack>

      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1fr) 320px' }, gap: 2.5, alignItems: 'start' }}>
        {/* Month grid */}
        <Card sx={{ overflow: 'hidden' }}>
          <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', bgcolor: 'background.subtle', borderBottom: 1, borderColor: 'divider' }}>
            {WEEKDAYS.map((day) => (
              <Typography key={day} variant="overline" component="div" sx={{ textAlign: 'center', py: 1.25, color: 'text.secondary' }}>{compact ? day.charAt(0) : day}</Typography>
            ))}
          </Box>
          <Box role="grid" aria-label={monthLabel} sx={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gridAutoRows: { xs: 'minmax(56px, auto)', sm: 'minmax(108px, auto)' } }}>
            {cells.map((cell, index) => {
              const onDay = eventsOnDate(filtered, cell.date);
              const isToday = cell.date === today;
              const openDay = (anchor) => setDayMenu({ anchor, date: cell.date });
              return (
                <Box
                  key={cell.date}
                  role="gridcell"
                  aria-label={`${formatDayLong(cell.date)}${isToday ? ' (today)' : ''}: ${onDay.length ? `${onDay.length} event${onDay.length === 1 ? '' : 's'}` : 'no events'}`}
                  aria-current={isToday ? 'date' : undefined}
                  data-date={cell.date}
                  onClick={compact && onDay.length ? (event) => openDay(event.currentTarget) : undefined}
                  sx={{
                    borderRight: (index + 1) % 7 === 0 ? 0 : 1, borderBottom: index >= cells.length - 7 ? 0 : 1, borderColor: 'divider',
                    p: { xs: 0.5, sm: 0.875 }, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 0.5,
                    cursor: compact && onDay.length ? 'pointer' : 'default',
                    bgcolor: !cell.inMonth ? 'background.subtle' : isToday ? alpha(theme.palette.primary.main, 0.05) : 'background.paper',
                  }}
                >
                  <Stack direction="row" alignItems="center" justifyContent="space-between">
                    <Box component="span" sx={{
                      fontSize: '0.75rem', width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: '50%', fontVariantNumeric: 'tabular-nums',
                      fontWeight: isToday ? 700 : cell.inMonth ? 600 : 400,
                      color: isToday ? '#fff' : cell.inMonth ? 'text.primary' : 'grey.400',
                      bgcolor: isToday ? 'primary.main' : 'transparent',
                    }}>
                      {cell.day}
                    </Box>
                    {isToday && !compact && <Typography variant="caption" sx={{ fontWeight: 700, color: 'primary.main', fontSize: '0.625rem', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Today</Typography>}
                  </Stack>
                  {compact ? (
                    onDay.length > 0 && (
                      <Stack direction="row" spacing={0.375} sx={{ pl: 0.5 }} aria-hidden>
                        {onDay.slice(0, 3).map((event) => <Box key={event.id} sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: colors(event.categoryKey).solid }} />)}
                      </Stack>
                    )
                  ) : (
                    <Stack spacing={0.375}>
                      {onDay.slice(0, MAX_IN_CELL).map((event) => eventChip(event, cell.date))}
                      {onDay.length > MAX_IN_CELL && (
                        <ButtonBase onClick={(event) => openDay(event.currentTarget)} aria-label={`Show all ${onDay.length} events on ${formatDayLong(cell.date)}`}
                          sx={{ justifyContent: 'flex-start', fontSize: '0.6875rem', color: 'primary.main', pl: 0.5, fontWeight: 700, borderRadius: 1, '&:hover': { textDecoration: 'underline' } }}>
                          +{onDay.length - MAX_IN_CELL} more
                        </ButtonBase>
                      )}
                    </Stack>
                  )}
                </Box>
              );
            })}
          </Box>
        </Card>

        {/* Agenda for the same month and filter */}
        <Card sx={{ p: 2.25, display: 'flex', flexDirection: 'column', gap: 2, height: 'fit-content' }}>
          <Stack direction="row" alignItems="center" spacing={1.25}>
            <IconTile icon={EventNoteOutlinedIcon} tone="primary" size={34} />
            <Box>
              <Typography variant="h6" component="h3">{MONTH_NAMES[view.month]} schedule</Typography>
              <Typography variant="caption">{agenda.length} {agenda.length === 1 ? 'event or deadline' : 'events & deadlines'}{category !== 'all' ? ` · ${categoryOf(category).label}` : ''}</Typography>
            </Box>
          </Stack>

          {agenda.length === 0 ? (
            <Box sx={{ py: 3, px: 1.5, textAlign: 'center', bgcolor: 'background.subtle', borderRadius: 2.5, border: 1, borderStyle: 'dashed', borderColor: 'grey.300' }}>
              <Typography variant="body2" color="text.secondary">
                {category === 'all' ? `CampusCore SIS lists no academic dates in ${monthLabel}.` : `No ${categoryOf(category).label.toLowerCase()} in ${monthLabel}.`}
              </Typography>
              {next && (
                <Button size="sm" variant="ghost" onClick={() => setView(monthOf(String(next.date).slice(0, 10)))} sx={{ mt: 1 }}>
                  Next: {next.title} · {formatEventDates(next)}
                </Button>
              )}
            </Box>
          ) : (
            <Stack spacing={1} component="ul" sx={{ listStyle: 'none', p: 0, m: 0 }}>
              {agenda.map((event) => {
                const c = colors(event.categoryKey);
                const start = String(event.date).slice(0, 10);
                const end = String(event.endDate ?? event.date).slice(0, 10);
                const past = end < today;
                const ongoing = start <= today && today <= end;
                return (
                  <li key={event.id}>
                    <ButtonBase
                      onClick={() => onSelectEvent(event)}
                      sx={{
                        display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-start', gap: 1.5, width: '100%', textAlign: 'left', p: 1.25, borderRadius: 2.5,
                        border: 1, borderColor: ongoing ? 'primary.light' : 'divider', opacity: past ? 0.7 : 1,
                        transition: 'border-color 160ms ease, background-color 160ms ease', '&:hover': { borderColor: 'grey.300', bgcolor: 'background.subtle' },
                      }}
                    >
                      <Stack alignItems="center" justifyContent="center" sx={{ minWidth: 44, py: 0.5, borderRadius: 2, bgcolor: c.bg, color: c.text }}>
                        <Typography sx={{ fontSize: '0.625rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'inherit' }}>
                          {new Date(`${start}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' })}
                        </Typography>
                        <Typography variant="metric" component="span" sx={{ fontSize: '1.125rem', lineHeight: 1.1, color: 'inherit' }}>{Number(start.slice(8, 10))}</Typography>
                      </Stack>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Stack direction="row" alignItems="center" spacing={0.75} useFlexGap flexWrap="wrap">
                          <Typography sx={{ fontSize: '0.6875rem', fontWeight: 700, color: c.text, textTransform: 'uppercase', letterSpacing: '0.04em' }}>{categoryOf(event.categoryKey).label}</Typography>
                          {ongoing && <Typography sx={{ fontSize: '0.6875rem', color: 'primary.main', fontWeight: 700 }}>• Today</Typography>}
                          {!ongoing && !past && event.isImportant && <Typography sx={{ fontSize: '0.6875rem', color: 'error.main', fontWeight: 700 }}>• Deadline</Typography>}
                        </Stack>
                        <Typography variant="body2" fontWeight={600} sx={{ mt: 0.25, lineHeight: 1.35 }}>{event.title}</Typography>
                        <Typography variant="caption" color="text.secondary">{formatEventDates(event)}</Typography>
                      </Box>
                    </ButtonBase>
                  </li>
                );
              })}
            </Stack>
          )}
          <Typography variant="caption" color="text.secondary">
            Official dates from CampusCore SIS{timeZoneLabel ? ` · today is decided in ${timeZoneLabel}` : ''}.
          </Typography>
        </Card>
      </Box>

      {/* All events of one day (from "+N more", or a tap on a phone) */}
      <Popover open={Boolean(dayMenu)} anchorEl={dayMenu?.anchor} onClose={() => setDayMenu(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }}
        PaperProps={{ sx: { p: 1.25, width: 280, maxWidth: 'calc(100vw - 32px)', borderRadius: 2.5 } }}>
        {dayMenu && (
          <Stack spacing={0.75}>
            <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>{formatDayLong(dayMenu.date)}</Typography>
            {dayEvents.map((event) => (
              eventChip(event, dayMenu.date, () => setDayMenu(null))
            ))}
          </Stack>
        )}
      </Popover>
    </Stack>
  );
};
