import React, { useState } from 'react';
import Box from '@mui/material/Box';
import TextField from '@mui/material/TextField';
import MenuItem from '@mui/material/MenuItem';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import Switch from '@mui/material/Switch';
import Alert from '@mui/material/Alert';
import Table from '@mui/material/Table';
import TableHead from '@mui/material/TableHead';
import TableBody from '@mui/material/TableBody';
import TableRow from '@mui/material/TableRow';
import TableCell from '@mui/material/TableCell';
import { ResponsiveTableContainer } from '../../components/common/ResponsiveTable';
import { alpha, useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import InputAdornment from '@mui/material/InputAdornment';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import WidgetsOutlinedIcon from '@mui/icons-material/WidgetsOutlined';
import SaveOutlinedIcon from '@mui/icons-material/SaveOutlined';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import { useApiQuery } from '../../hooks/useApiQuery';
import { adminApi } from '../../services/api';
import { Button } from '../../components/common/Button';
import { Badge } from '../../components/common/Badge';
import { PageHeader } from '../../components/common/PageHeader';
import { useToast } from '../../components/common/Toast';
import { DataState } from '../../components/common/DataState';

/**
 * Widget entitlements.
 *
 * This grid is the single place that decides what a student's dashboard contains. Nothing
 * in the React tree asks "which student is this?" — the dashboard endpoint reads these
 * rows for the student's tier and returns only the permitted widgets.
 */
export const AdminEntitlementsPage = () => {
  const { showToast } = useToast();
  const { data, loading, error, refetch, setData } = useApiQuery(() => adminApi.getEntitlements());
  const [pending, setPending] = useState({});
  const [saving, setSaving] = useState(false);

  const [persona, setPersona] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  // Phones get purpose-built widget cards; from `sm` up the table below is unchanged.
  const isPhone = useMediaQuery(useTheme().breakpoints.down('sm'), { noSsr: true });
  const audiences = [...(data?.tiers ?? []), { id: 'FACULTY', name: 'Faculty' }];
  const selected = persona || data?.tiers?.[0]?.id;
  const tiers = audiences.filter((tier) => tier.id === selected);
  const widgets = selected === 'FACULTY' ? data?.faculty?.widgets ?? [] : data?.widgets ?? [];
  const matrix = [...(data?.matrix ?? []), { tierId: 'FACULTY', entitlements: data?.faculty?.entitlements ?? [] }];

  const cellKey = (tierId, widgetKey) => `${tierId}::${widgetKey}`;

  const isEnabled = (tierId, widgetKey) => {
    const key = cellKey(tierId, widgetKey);
    if (key in pending) return pending[key];
    const row = matrix.find((entry) => entry.tierId === tierId);
    return row?.entitlements.find((e) => e.widgetKey === widgetKey)?.enabled ?? false;
  };

  const toggle = (tierId, widgetKey) => {
    const key = cellKey(tierId, widgetKey);
    const current = isEnabled(tierId, widgetKey);
    setPending((prev) => {
      const next = { ...prev };
      // Toggling back to the stored value removes it from the pending set.
      const row = matrix.find((entry) => entry.tierId === tierId);
      const stored = row?.entitlements.find((e) => e.widgetKey === widgetKey)?.enabled ?? false;
      if (stored === !current) delete next[key];
      else next[key] = !current;
      return next;
    });
  };

  const changeCount = Object.keys(pending).length;
  // The phone cards show the same filtered list as the table.
  const visibleWidgets = widgets.filter((widget) => `${widget.label} ${widget.category}`.toLowerCase().includes(search.toLowerCase()) && (status === 'all' || isEnabled(selected, widget.key) === (status === 'on')));

  const handleSave = async () => {
    setSaving(true);
    try {
      const updates = Object.entries(pending).map(([key, enabled]) => {
        const [tierId, widgetKey] = key.split('::');
        return { tierId, widgetKey, enabled };
      });
      const result = await adminApi.updateEntitlements(updates);
      setData(result);
      setPending({});
      showToast(`${updates.length} entitlement change${updates.length === 1 ? '' : 's'} applied.`);
    } catch (caught) {
      showToast(caught?.message ?? 'The entitlements could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <DataState loading={loading} error={error} onRetry={refetch} loadingLabel="Loading entitlements…" minHeight={360}>
      {() => (
        <Box>
          <PageHeader
            title="Widget Entitlements"
            description="Choose a persona, then manage its dashboard widgets. Saved changes apply on the next dashboard load."
            actions={
              <Button variant="primary" size="sm" icon={SaveOutlinedIcon} loading={saving} disabled={changeCount === 0} onClick={handleSave}>
                {changeCount === 0 ? 'No changes' : `Save ${changeCount} change${changeCount === 1 ? '' : 's'}`}
              </Button>
            }
          />

          <Stack spacing={2.5}>
            <Alert severity="info" icon={<InfoOutlinedIcon fontSize="inherit" />} sx={{ alignItems: 'center', '& .MuiAlert-message': { pt: 0.75 } }}>
              <Stack direction="row" alignItems="center" useFlexGap flexWrap="wrap" spacing={0.75}>
                <span>Managing dashboard visibility:</span>
                {tiers.map((tier) => (
                  <Badge key={tier.id} variant="neutral" sx={{ bgcolor: 'background.paper' }}>{tier.name}</Badge>
                ))}
              </Stack>
            </Alert>

            {isPhone ? (
              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1.25 }}>
                <TextField
                  size="small"
                  placeholder="Search widgets"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  inputProps={{ 'aria-label': 'Search widgets' }}
                  InputProps={{ startAdornment: <InputAdornment position="start"><SearchRoundedIcon sx={{ fontSize: 19, color: 'grey.400' }} /></InputAdornment> }}
                  sx={{ gridColumn: '1 / -1' }}
                />
                <TextField select size="small" label="Persona" value={selected ?? ''} onChange={(e) => setPersona(e.target.value)}>
                  {audiences.map((tier) => <MenuItem key={tier.id} value={tier.id}>{tier.name}</MenuItem>)}
                </TextField>
                <TextField select size="small" label="Widget state" value={status} onChange={(e) => setStatus(e.target.value)}>
                  <MenuItem value="all">All widgets</MenuItem><MenuItem value="on">Enabled</MenuItem><MenuItem value="off">Disabled</MenuItem>
                </TextField>
              </Box>
            ) : (
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField select label="Persona" value={selected ?? ''} onChange={(e) => setPersona(e.target.value)}>
                {audiences.map((tier) => <MenuItem key={tier.id} value={tier.id}>{tier.name}</MenuItem>)}
              </TextField>
              <TextField label="Search widgets" value={search} onChange={(e) => setSearch(e.target.value)} />
              <TextField select label="Widget state" value={status} onChange={(e) => setStatus(e.target.value)}>
                <MenuItem value="all">All widgets</MenuItem><MenuItem value="on">Enabled</MenuItem><MenuItem value="off">Disabled</MenuItem>
              </TextField>
            </Stack>
            )}
            {isPhone ? (
              <Stack spacing={1.25}>
                {visibleWidgets.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center', py: 3 }}>No widgets match these filters.</Typography>}
                {visibleWidgets.map((widget) => (
                  <Card key={widget.id} component="article" aria-label={widget.label} sx={{ p: 1.75 }}>
                    <Stack direction="row" spacing={1.5} alignItems="flex-start">
                      <Box sx={{ width: 34, height: 34, borderRadius: 2, bgcolor: 'primary.lighter', color: 'primary.main', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                        <WidgetsOutlinedIcon sx={{ fontSize: 18 }} />
                      </Box>
                      <Box sx={{ minWidth: 0, flex: 1 }}>
                        <Typography variant="subtitle2" component="h2" sx={{ fontWeight: 600, lineHeight: 1.35 }}>{widget.label}</Typography>
                        <Box component="code" sx={{ display: 'block', fontSize: '0.6875rem', color: 'text.secondary', overflowWrap: 'anywhere', mt: 0.25 }}>{widget.key}</Box>
                      </Box>
                      <Badge variant="neutral" sx={{ flexShrink: 0 }}>{widget.category}</Badge>
                    </Stack>
                    <Stack sx={{ mt: 1.25, borderTop: 1, borderColor: 'divider' }}>
                      {tiers.map((tier) => {
                        const enabled = isEnabled(tier.id, widget.key);
                        const dirty = cellKey(tier.id, widget.key) in pending;
                        return (
                          <Stack key={tier.id} component="label" direction="row" alignItems="center" justifyContent="space-between" spacing={1} sx={{ pt: 0.75, cursor: 'pointer' }}>
                            <Stack direction="row" alignItems="center" spacing={1} sx={{ minWidth: 0 }}>
                              <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 500 }}>{tier.name}</Typography>
                              {dirty && <Badge variant="primary">Unsaved</Badge>}
                            </Stack>
                            <Stack direction="row" alignItems="center" spacing={0.5}>
                              <Typography variant="caption" sx={{ fontWeight: 600, color: enabled ? 'success.main' : 'text.secondary', minWidth: 22, textAlign: 'right' }}>{enabled ? 'On' : 'Off'}</Typography>
                              <Switch checked={enabled} disabled={saving} onChange={() => toggle(tier.id, widget.key)} inputProps={{ 'aria-label': `${widget.label} for ${tier.name}` }} color="success" />
                            </Stack>
                          </Stack>
                        );
                      })}
                    </Stack>
                  </Card>
                ))}
              </Stack>
            ) : (
            <Card>
              <ResponsiveTableContainer sx={{ borderRadius: 0 }}>
                <Table sx={{ minWidth: 640 }}>
                  <TableHead>
                    <TableRow>
                      <TableCell>Widget</TableCell>
                      {tiers.map((tier) => (
                        <TableCell key={tier.id} align="center" sx={{ minWidth: 130 }}>{tier.name}</TableCell>
                      ))}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {widgets.filter((widget) => `${widget.label} ${widget.category}`.toLowerCase().includes(search.toLowerCase()) && (status === 'all' || isEnabled(selected, widget.key) === (status === 'on'))).map((widget) => (
                      <TableRow key={widget.id} hover>
                        <TableCell>
                          <Stack direction="row" alignItems="center" spacing={1.5}>
                            <WidgetsOutlinedIcon sx={{ fontSize: 18, color: 'grey.400', flexShrink: 0 }} />
                            <Box sx={{ minWidth: 0 }}>
                              <Typography variant="body2" fontWeight={600}>{widget.label}</Typography>
                              <Box component="code" sx={{ fontSize: '0.6875rem', color: 'text.secondary' }}>{widget.key}</Box>
                            </Box>
                            <Badge variant="neutral">{widget.category}</Badge>
                          </Stack>
                        </TableCell>
                        {tiers.map((tier) => {
                          const enabled = isEnabled(tier.id, widget.key);
                          const dirty = cellKey(tier.id, widget.key) in pending;
                          return (
                            <TableCell key={tier.id} align="center">
                              <Box
                                component="label"
                                sx={(theme) => ({
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 0.25,
                                  pr: 1.25,
                                  pl: 0.25,
                                  borderRadius: 999,
                                  cursor: 'pointer',
                                  border: `1px solid ${dirty ? theme.palette.primary.main : 'transparent'}`,
                                  bgcolor: dirty ? alpha(theme.palette.primary.main, 0.06) : 'transparent',
                                  transition: 'background-color 160ms ease, border-color 160ms ease',
                                })}
                              >
                                <Switch
                                  size="small"
                                  checked={enabled}
                                  disabled={saving}
                                  onChange={() => toggle(tier.id, widget.key)}
                                  inputProps={{ 'aria-label': `${widget.label} for ${tier.name}` }}
                                  color="success"
                                />
                                <Typography variant="caption" sx={{ fontWeight: 600, color: enabled ? 'success.main' : 'text.secondary', minWidth: 20, textAlign: 'left' }}>
                                  {enabled ? 'On' : 'Off'}
                                </Typography>
                              </Box>
                            </TableCell>
                          );
                        })}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ResponsiveTableContainer>
            </Card>
            )}
          </Stack>
        </Box>
      )}
    </DataState>
  );
};

export default AdminEntitlementsPage;
