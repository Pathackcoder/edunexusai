import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import Box from '@mui/material/Box';
import { CalendarGrid } from '../../components/calendar/CalendarGrid';
import { CalendarEventModal } from '../../components/calendar/CalendarEventModal';
import { PageHeader } from '../../components/common/PageHeader';
import { useApiQuery } from '../../hooks/useApiQuery';
import { sisApi } from '../../services/api';
import { toCalendarEvents } from '../../components/sis/sisData';
import { DataState } from '../../components/common/DataState';
import { CalendarSyncPanel } from '../../components/calendar/CalendarSyncPanel';
import { useAuth } from '../../context/AuthContext';
import { todayIn } from '../../components/calendar/calendarModel';
import { zoneLabel } from '../../utils/zonedTime';

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const CalendarPage = () => {
  const [selectedCalendarEvent, setSelectedCalendarEvent] = useState(null);
  const { isAdmin, isStudent, can } = useAuth();
  const showSync = !isAdmin && (!isStudent || can('feature.calendar_sync'));
  // Official academic calendar: CampusCore SIS.
  const { data, loading, error, refetch } = useApiQuery(() => sisApi.calendar());
  // Today's date at the institution (its timezone), so the calendar opens on the actual current month.
  const meta = useApiQuery(() => sisApi.calendarMeta());
  const academicCalendarEvents = toCalendarEvents(data ?? []);
  const timeZone = meta.data?.timezone ?? null;
  // The institution's today; if it cannot be read, the device's date (still today, only its zone may differ).
  const today = timeZone ? todayIn(timeZone) : meta.data?.today ?? todayIn(null);

  // ?date=YYYY-MM-DD opens that month; ?event=<id> also opens that event (links from the global search).
  const [params, setParams] = useSearchParams();
  const focusDate = DATE.test(params.get('date') ?? '') ? params.get('date') : null;
  const linkedEvent = params.get('event');
  useEffect(() => {
    if (!linkedEvent || !data) return;
    const found = academicCalendarEvents.find((event) => String(event.id) === linkedEvent);
    if (found) setSelectedCalendarEvent(found);
    setParams((current) => { const next = new URLSearchParams(current); next.delete('event'); return next; }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkedEvent, data]);

  return (
    <DataState
      loading={loading || meta.loading}
      error={error}
      onRetry={refetch}
      loadingLabel="Loading the academic calendar…"
      isEmpty={academicCalendarEvents.length === 0}
      emptyTitle="No calendar events"
      emptyMessage="Official term dates will appear here once the registrar publishes them."
    >
      {() => (
        <Box>
          <PageHeader
            title="University Academic Calendar"
            description="Official term dates, registration deadlines, examination periods and holidays from CampusCore SIS."
          />

          {showSync && (
            <Box sx={{ mb: 2.5 }}>
              <CalendarSyncPanel />
            </Box>
          )}

          {/* Month grid and agenda */}
          <CalendarGrid
            events={academicCalendarEvents}
            onSelectEvent={setSelectedCalendarEvent}
            today={today}
            focusDate={focusDate}
            timeZoneLabel={timeZone ? zoneLabel(timeZone) : null}
          />

          {/* Event details */}
          <CalendarEventModal
            isOpen={!!selectedCalendarEvent}
            onClose={() => setSelectedCalendarEvent(null)}
            event={selectedCalendarEvent}
          />
        </Box>
      )}
    </DataState>
  );
};

export default CalendarPage;
