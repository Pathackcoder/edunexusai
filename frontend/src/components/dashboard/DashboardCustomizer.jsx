import React, { useMemo, useState } from 'react';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import TextField from '@mui/material/TextField';
import InputAdornment from '@mui/material/InputAdornment';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import Alert from '@mui/material/Alert';
import { alpha } from '@mui/material/styles';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import CheckRoundedIcon from '@mui/icons-material/CheckRounded';
import CloseRoundedIcon from '@mui/icons-material/CloseRounded';
import TuneRoundedIcon from '@mui/icons-material/TuneRounded';
import RestartAltRoundedIcon from '@mui/icons-material/RestartAltRounded';
import WidgetsOutlinedIcon from '@mui/icons-material/WidgetsOutlined';
import ScheduleRoundedIcon from '@mui/icons-material/ScheduleRounded';
import InsightsOutlinedIcon from '@mui/icons-material/InsightsOutlined';
import AccountBalanceWalletOutlinedIcon from '@mui/icons-material/AccountBalanceWalletOutlined';
import AssignmentOutlinedIcon from '@mui/icons-material/AssignmentOutlined';
import SavingsOutlinedIcon from '@mui/icons-material/SavingsOutlined';
import CampaignOutlinedIcon from '@mui/icons-material/CampaignOutlined';
import NotificationsActiveOutlinedIcon from '@mui/icons-material/NotificationsActiveOutlined';
import MailOutlineRoundedIcon from '@mui/icons-material/MailOutlineRounded';
import LocalLibraryOutlinedIcon from '@mui/icons-material/LocalLibraryOutlined';
import EventOutlinedIcon from '@mui/icons-material/EventOutlined';
import SchoolOutlinedIcon from '@mui/icons-material/SchoolOutlined';
import SupportAgentOutlinedIcon from '@mui/icons-material/SupportAgentOutlined';
import ForumOutlinedIcon from '@mui/icons-material/ForumOutlined';
import RouteOutlinedIcon from '@mui/icons-material/RouteOutlined';
import EmojiEventsOutlinedIcon from '@mui/icons-material/EmojiEventsOutlined';
import WorkOutlineRoundedIcon from '@mui/icons-material/WorkOutlineRounded';
import { Button } from '../common/Button';
import { Modal } from '../common/Modal';
import { DetailDrawer } from '../common/DetailDrawer';
import { WidgetEmpty } from '../common/FitList';
import { filterLibrary, groupOf, libraryGroups } from '../../pages/dashboard/dashboardPersonalization';

/**
 * Student dashboard customization: the editing toolbar, the widget library, the reset confirmation and the
 * per-card controls. The library shows only the widgets the server says this student is entitled to; nothing here
 * decides access. Widgets themselves are untouched: these components only wrap or list them.
 */

const WIDGET_ICONS = {
  'dashboard.schedule': ScheduleRoundedIcon,
  'dashboard.progress': InsightsOutlinedIcon,
  'dashboard.degree_progress': SchoolOutlinedIcon,
  'dashboard.tuition': AccountBalanceWalletOutlinedIcon,
  'dashboard.assignments': AssignmentOutlinedIcon,
  'dashboard.financial_aid': SavingsOutlinedIcon,
  'dashboard.announcements': CampaignOutlinedIcon,
  'dashboard.notifications': NotificationsActiveOutlinedIcon,
  'dashboard.mail': MailOutlineRoundedIcon,
  'dashboard.library': LocalLibraryOutlinedIcon,
  'dashboard.calendar': EventOutlinedIcon,
  'dashboard.requests': SupportAgentOutlinedIcon,
  'dashboard.advising': ForumOutlinedIcon,
  'dashboard.learning_path': RouteOutlinedIcon,
  'dashboard.achievements': EmojiEventsOutlinedIcon,
  'dashboard.opportunities': WorkOutlineRoundedIcon,
};
export const widgetIcon = (key) => WIDGET_ICONS[key] ?? WidgetsOutlinedIcon;

/** Shown under the hero while customizing: what you can do, and save / cancel. */
export function CustomizeToolbar({ dirty, saving, onAddWidgets, onReset, onCancel, onSave }) {
  return (
    <Card
      role="region"
      aria-label="Customize dashboard"
      sx={(theme) => ({
        // Sticky from tablet up; on phones it would cover too much of the screen while scrolling.
        position: { xs: 'static', md: 'sticky' },
        top: { md: 72 },
        zIndex: 5,
        px: { xs: 1.75, sm: 2.25 },
        py: 1.5,
        borderColor: alpha(theme.palette.primary.main, 0.35),
        bgcolor: alpha(theme.palette.background.paper, 0.96),
        backdropFilter: 'blur(8px)',
      })}
    >
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={{ xs: 1.25, md: 2 }} alignItems={{ md: 'center' }}>
        <Stack direction="row" spacing={1.25} alignItems="center" sx={{ flex: 1, minWidth: 0 }}>
          <TuneRoundedIcon color="primary" aria-hidden />
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle2" component="h2">Customizing your dashboard</Typography>
            <Typography variant="caption" component="p" color="text.secondary">
              Drag cards (or use the grip and arrow keys) to reorder, remove what you don’t need, and add more from the library.
            </Typography>
          </Box>
        </Stack>
        <Stack direction="row" spacing={1} useFlexGap flexWrap="wrap" justifyContent={{ xs: 'flex-start', md: 'flex-end' }}>
          <Button variant="outline" size="sm" icon={AddRoundedIcon} onClick={onAddWidgets}>Add widgets</Button>
          <Button variant="ghost" size="sm" icon={RestartAltRoundedIcon} onClick={onReset} mutates>Reset to default</Button>
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={saving}>Cancel</Button>
          <Button variant="primary" size="sm" icon={CheckRoundedIcon} onClick={onSave} loading={saving} disabled={!dirty} mutates>Save</Button>
        </Stack>
      </Stack>
    </Card>
  );
}

/** Remove control on a card while customizing. */
export function RemoveWidgetButton({ label, onRemove }) {
  return (
    <Tooltip title={`Remove ${label}`} placement="top" disableInteractive>
      <IconButton
        data-no-drag
        size="small"
        onClick={onRemove}
        aria-label={`Remove ${label} from your dashboard`}
        sx={(theme) => ({
          // A corner badge just outside the card, so it never covers the card's own header controls.
          position: 'absolute',
          top: -11,
          right: -11,
          zIndex: 4,
          width: 28,
          height: 28,
          bgcolor: theme.palette.background.paper,
          border: `1px solid ${theme.palette.divider}`,
          boxShadow: `0 4px 12px -6px ${alpha(theme.palette.common.black, 0.3)}`,
          '&:hover, &:focus-visible': { bgcolor: theme.palette.error.lighter ?? alpha(theme.palette.error.main, 0.1), color: 'error.main' },
        })}
      >
        <CloseRoundedIcon sx={{ fontSize: 17 }} />
      </IconButton>
    </Tooltip>
  );
}

/** A widget added while customizing: its data loads when the dashboard is saved. */
export function PendingWidgetCard({ widgetKey, label, description }) {
  const Icon = widgetIcon(widgetKey);
  return (
    <Card sx={{ width: '100%', p: 2.5, display: 'flex', flexDirection: 'column', borderStyle: 'dashed' }}>
      <WidgetEmpty icon={Icon} title={label}>
        {description ? `${description} ` : ''}It will show your information once you save.
      </WidgetEmpty>
    </Card>
  );
}

/** Nothing on the dashboard: say so, and offer the way back. */
export function EmptyDashboardState({ onAddWidgets, canEdit }) {
  return (
    <Card sx={{ p: { xs: 3, sm: 4 } }}>
      <WidgetEmpty
        icon={WidgetsOutlinedIcon}
        title="Your dashboard is empty"
        action={canEdit ? <Button variant="primary" size="sm" icon={AddRoundedIcon} onClick={onAddWidgets} mutates>Add widgets</Button> : null}
      >
        You have removed every widget. Add the ones you want to see; nothing you are entitled to has been taken away.
      </WidgetEmpty>
    </Card>
  );
}

/** Confirm before going back to the default dashboard. */
export function ResetDashboardDialog({ open, busy, onCancel, onConfirm }) {
  return (
    <Modal
      isOpen={open}
      onClose={busy ? () => {} : onCancel}
      title="Reset your dashboard?"
      subtitle="Back to the default layout for your account"
      maxWidth="460px"
      footer={(
        <Stack direction="row" spacing={1} justifyContent="flex-end">
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>Keep my layout</Button>
          <Button variant="primary" size="sm" icon={RestartAltRoundedIcon} onClick={onConfirm} loading={busy} mutates>Reset dashboard</Button>
        </Stack>
      )}
    >
      <Typography variant="body2" color="text.secondary">
        All the widgets available to you are shown again, in the default order. This only changes how your dashboard
        looks: it does not add or remove any access, and nobody else’s dashboard is affected.
      </Typography>
    </Modal>
  );
}

/**
 * The widget library: every widget this student may use (from the server), searchable and grouped, with its
 * added / not added state. Adding or removing only changes the draft until the dashboard is saved.
 */
export function WidgetLibraryDrawer({ open, onClose, widgets, loading, error, onRetry, isAdded, onAdd, onRemove }) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('ALL');
  const groups = useMemo(() => libraryGroups(widgets ?? []), [widgets]);
  const shown = filterLibrary(widgets ?? [], { query, group });
  const addedCount = (widgets ?? []).filter((widget) => isAdded(widget.key)).length;

  return (
    <DetailDrawer
      open={open}
      onClose={onClose}
      labelId="widget-library-title"
      width={440}
      header={(
        <Box sx={{ pr: 4 }}>
          <Typography variant="overline" sx={{ color: 'rgba(255,255,255,0.72)' }}>Customize dashboard</Typography>
          <Typography id="widget-library-title" variant="h5" component="h2" sx={{ color: '#fff' }}>Widget library</Typography>
          <Typography variant="body2" sx={{ color: 'rgba(255,255,255,0.78)', mt: 0.5 }}>
            {widgets ? `${addedCount} of ${widgets.length} on your dashboard. Only widgets available to your account are listed.` : 'Widgets available to your account.'}
          </Typography>
        </Box>
      )}
      footer={<Button variant="primary" size="sm" onClick={onClose}>Done</Button>}
    >
      <TextField
        size="small"
        placeholder="Search widgets"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        inputProps={{ 'aria-label': 'Search widgets' }}
        InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon fontSize="small" /></InputAdornment> }}
      />
      {groups.length > 1 && (
        <Stack direction="row" spacing={0.75} useFlexGap flexWrap="wrap" role="group" aria-label="Filter by category">
          {['ALL', ...groups].map((name) => (
            <Chip
              key={name}
              size="small"
              label={name === 'ALL' ? 'All' : name}
              color={group === name ? 'primary' : 'default'}
              variant={group === name ? 'filled' : 'outlined'}
              onClick={() => setGroup(name)}
              aria-pressed={group === name}
            />
          ))}
        </Stack>
      )}
      {error && <Alert severity="error" action={onRetry ? <Button variant="ghost" size="sm" onClick={onRetry}>Try again</Button> : null}>{error}</Alert>}
      {loading && <Typography variant="body2" color="text.secondary" role="status">Loading your widgets…</Typography>}
      {!loading && widgets && shown.length === 0 && (
        <Typography variant="body2" color="text.secondary" role="status">{widgets.length ? 'No widgets match your search.' : 'No widgets are available to your account. Your institution decides which widgets you can use.'}</Typography>
      )}
      <Stack spacing={1} component="ul" sx={{ listStyle: 'none', p: 0, m: 0 }} aria-label="Available widgets">
        {shown.map((widget) => {
          const Icon = widgetIcon(widget.key);
          const added = isAdded(widget.key);
          return (
            <Box
              component="li"
              key={widget.key}
              sx={(theme) => ({
                display: 'flex',
                alignItems: 'center',
                gap: 1.5,
                p: 1.5,
                borderRadius: '14px',
                border: 1,
                borderColor: added ? alpha(theme.palette.primary.main, 0.35) : 'divider',
                bgcolor: added ? alpha(theme.palette.primary.main, 0.04) : 'background.paper',
              })}
            >
              <Box sx={(theme) => ({ width: 38, height: 38, borderRadius: '11px', flexShrink: 0, display: 'grid', placeItems: 'center', color: 'primary.main', bgcolor: alpha(theme.palette.primary.main, 0.1) })}>
                <Icon sx={{ fontSize: 20 }} aria-hidden />
              </Box>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Stack direction="row" spacing={0.75} alignItems="center" useFlexGap flexWrap="wrap">
                  <Typography variant="subtitle2" component="h3">{widget.label}</Typography>
                  <Typography variant="caption" color="text.secondary">{groupOf(widget.key)}</Typography>
                </Stack>
                {widget.description && <Typography variant="caption" component="p" color="text.secondary" sx={{ lineHeight: 1.45 }}>{widget.description}</Typography>}
              </Box>
              {added ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onRemove(widget.key)}
                  aria-label={`Remove ${widget.label} from your dashboard`}
                  // "Added" at rest; on hover or keyboard focus it says what a click does.
                  sx={{ '& .when-active': { display: 'none' }, '&:hover .when-idle, &:focus-visible .when-idle': { display: 'none' }, '&:hover .when-active, &:focus-visible .when-active': { display: 'inline-flex' } }}
                >
                  <Stack direction="row" spacing={0.5} alignItems="center" component="span" className="when-idle"><CheckRoundedIcon sx={{ fontSize: 16, color: 'success.main' }} aria-hidden /><span>Added</span></Stack>
                  <Stack direction="row" spacing={0.5} alignItems="center" component="span" className="when-active" sx={{ color: 'error.main' }}><CloseRoundedIcon sx={{ fontSize: 16 }} aria-hidden /><span>Remove</span></Stack>
                </Button>
              ) : (
                <Button variant="outline" size="sm" icon={AddRoundedIcon} onClick={() => onAdd(widget.key)} aria-label={`Add ${widget.label} to your dashboard`}>Add</Button>
              )}
            </Box>
          );
        })}
      </Stack>
    </DetailDrawer>
  );
}
