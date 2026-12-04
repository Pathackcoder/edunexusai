import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import IconButton from '@mui/material/IconButton';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import MoreHorizRoundedIcon from '@mui/icons-material/MoreHorizRounded';
import BlockRoundedIcon from '@mui/icons-material/BlockRounded';
import CheckCircleOutlineRoundedIcon from '@mui/icons-material/CheckCircleOutlineRounded';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import TextField from '@mui/material/TextField';
import InputAdornment from '@mui/material/InputAdornment';
import Avatar from '@mui/material/Avatar';
import Table from '@mui/material/Table';
import TableHead from '@mui/material/TableHead';
import TableBody from '@mui/material/TableBody';
import TableRow from '@mui/material/TableRow';
import TableCell from '@mui/material/TableCell';
import { ResponsiveTableContainer } from '../../components/common/ResponsiveTable';
import Tooltip from '@mui/material/Tooltip';
import SearchRoundedIcon from '@mui/icons-material/SearchRounded';
import PersonAddAlt1OutlinedIcon from '@mui/icons-material/PersonAddAlt1Outlined';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import { useApiQuery } from '../../hooks/useApiQuery';
import { adminApi } from '../../services/api';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { PageHeader } from '../../components/common/PageHeader';
import { FilterChips } from '../../components/common/FilterChips';
import { useToast } from '../../components/common/Toast';
import { DataState } from '../../components/common/DataState';
import { OnboardPersonDialog } from '../../components/admin/OnboardPersonDialog';
import { PersonSystemsDialog } from '../../components/admin/PersonSystemsDialog';
import { AccountAccessDrawer, ROLE_LABEL } from '../../components/admin/AccountAccessDrawer';
import { ImpersonateDialog } from '../../components/admin/ImpersonateDialog';
import { useAuth } from '../../context/AuthContext';
import { viewAsOffer } from '../../viewAs/handoff';

// Roles an administrator can choose (Alumni is no longer offered).
const ROLES = ['STUDENT', 'FACULTY', 'STAFF', 'ADMIN'];
const ROLE_STATUS_HINT = { UNLINKED: 'record missing', SIS_NOT_LINKED: 'SIS link missing' };

/**
 * User management. One row per account, whatever its roles: a faculty member who is also a student
 * appears once, with both roles. Each role badge shows whether its record is linked; Access opens
 * the account's roles, records, links and sign-in identities, where roles are added and removed
 * under the rules (Student/Faculty only by linking the institutional record).
 *
 * Impersonate opens a read-only View-As of an active student's or faculty member's portal in a new tab, for
 * administrators holding the users.view_as permission (the server decides; the button only reflects it).
 *
 * Changing a student's tier here is the configurability demonstration: the next dashboard
 * that student loads returns a different widget set, with no code change and no deploy.
 */
/** The Impersonate action for one row: hidden where View-As never applies, disabled (with the reason) where it cannot. */
const ImpersonateAction = ({ offer, name, onOpen }) => {
  if (!offer.show) return null;
  return (
    <Tooltip title={offer.enabled ? 'Open a read-only View-As of this portal in a new tab' : offer.reason}>
      <span style={{ display: 'inline-flex' }}>
        <Button
          variant="ghost"
          size="sm"
          icon={VisibilityOutlinedIcon}
          disabled={!offer.enabled}
          onClick={onOpen}
          aria-label={`Impersonate ${name} (read-only View-As in a new tab)`}
          sx={{ color: 'primary.main', px: 1, minWidth: 0, '& .MuiButton-startIcon': { mr: 0.5 }, '&:hover': { bgcolor: 'primary.lighter' } }}
        >
          Impersonate
        </Button>
      </span>
    </Tooltip>
  );
};


const initials = (name) => name?.split(' ').map((part) => part.charAt(0)).slice(0, 2).join('');
const roleBadges = (user) => (user.roleDetails ?? user.roles.map((key) => ({ key, category: key === 'ADMIN' ? 'ADMINISTRATIVE' : 'COMMUNITY', status: 'ACTIVE' })));
const roleVariant = (role) => (role.status !== 'ACTIVE' ? 'warning' : role.category === 'ADMINISTRATIVE' ? 'purple' : role.key === 'FACULTY' ? 'primary' : 'neutral');
const roleText = (role) => `${ROLE_LABEL[role.key] ?? role.key}${role.status !== 'ACTIVE' ? ` · ${ROLE_STATUS_HINT[role.status] ?? role.status.toLowerCase()}` : ''}`;
const fieldLabel = { display: 'block', fontSize: '0.6875rem', fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'text.secondary', mb: 0.5 };

/**
 * Phones only: one account as a card (the table is used from the `sm` breakpoint up). Same data and the same
 * actions as a table row: Access and Systems as buttons; Impersonate and Suspend/Reactivate in the "More" menu.
 */
function MobileUserCard({ user, tierOptions, offer, onTier, onAccess, onSystems, onImpersonate, onStatus }) {
  const [menu, setMenu] = useState(null);
  const active = user.status === 'ACTIVE';
  return (
    <Card component="article" aria-label={user.fullName} sx={{ p: 2 }}>
      <Stack direction="row" spacing={1.5} alignItems="flex-start">
        <Avatar sx={{ width: 40, height: 40, fontSize: '0.875rem', fontWeight: 600, bgcolor: 'primary.lighter', color: 'primary.dark' }}>{initials(user.fullName)}</Avatar>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography variant="subtitle2" component="h2" sx={{ fontWeight: 600, lineHeight: 1.35 }}>{user.fullName}</Typography>
          <Typography variant="caption" color="text.secondary" component="p" sx={{ overflowWrap: 'anywhere', lineHeight: 1.4 }}>{user.email}</Typography>
        </Box>
      </Stack>

      <Stack direction="row" spacing={1} alignItems="flex-start" justifyContent="space-between" sx={{ mt: 1.5 }}>
        <Stack direction="row" useFlexGap flexWrap="wrap" spacing={0.75} sx={{ minWidth: 0 }}>
          {roleBadges(user).map((role) => <Badge key={role.key} variant={roleVariant(role)} dot={role.status !== 'ACTIVE'}>{roleText(role)}</Badge>)}
        </Stack>
        <Badge variant={active ? 'success' : 'warning'} dot sx={{ flexShrink: 0 }}>{user.status}</Badge>
      </Stack>

      <Box sx={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.25fr)', columnGap: 1.5, mt: 1.75, p: 1.5, borderRadius: 2, bgcolor: 'grey.50', border: 1, borderColor: 'divider', alignItems: 'start' }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography component="span" sx={fieldLabel}>Identifier</Typography>
          <Typography variant="body2" sx={{ fontWeight: 500, fontVariantNumeric: 'tabular-nums', overflowWrap: 'anywhere', lineHeight: '32px' }}>{user.studentNumber ?? user.employeeNumber ?? '—'}</Typography>
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography component="span" sx={fieldLabel}>Student tier</Typography>
          {user.roles.includes('STUDENT') ? (
            <TextField
              select
              fullWidth
              value={user.tier?.key ?? ''}
              onChange={(e) => onTier(e.target.value)}
              SelectProps={{ native: true }}
              inputProps={{ 'aria-label': `Student tier for ${user.fullName}` }}
              sx={{ '& .MuiNativeSelect-select': { py: 0.75, fontSize: '0.8125rem' }, '& .MuiOutlinedInput-root': { bgcolor: 'background.paper' } }}
            >
              {tierOptions.map((tier) => <option key={tier.key} value={tier.key}>{tier.name}</option>)}
            </TextField>
          ) : (
            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: '32px' }}>Not a student</Typography>
          )}
        </Box>
      </Box>

      <Stack direction="row" spacing={1} alignItems="center" sx={{ mt: 1.75 }}>
        <Button variant="secondary" size="sm" onClick={onAccess} sx={{ flex: 1 }}>Access</Button>
        <Button variant="secondary" size="sm" onClick={onSystems} sx={{ flex: 1 }}>Systems</Button>
        <IconButton
          aria-label={`More actions for ${user.fullName}`}
          aria-haspopup="menu"
          aria-expanded={Boolean(menu)}
          onClick={(event) => setMenu(event.currentTarget)}
          sx={{ width: 36, height: 36, border: 1, borderColor: 'divider', borderRadius: 2 }}
        >
          <MoreHorizRoundedIcon fontSize="small" />
        </IconButton>
      </Stack>
      <Menu anchorEl={menu} open={Boolean(menu)} onClose={() => setMenu(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
        {offer.show && (
          <MenuItem disabled={!offer.enabled} onClick={() => { setMenu(null); onImpersonate(); }} aria-label={`Impersonate ${user.fullName} (read-only View-As in a new tab)`}>
            <ListItemIcon><VisibilityOutlinedIcon fontSize="small" color="primary" /></ListItemIcon>
            <ListItemText primary="Impersonate" secondary={offer.enabled ? 'Read-only View-As in a new tab' : offer.reason} secondaryTypographyProps={{ sx: { whiteSpace: 'normal', maxWidth: 220 } }} />
          </MenuItem>
        )}
        <MenuItem onClick={() => { setMenu(null); onStatus(); }} sx={{ color: active ? 'error.main' : 'success.main' }}>
          <ListItemIcon sx={{ color: 'inherit' }}>{active ? <BlockRoundedIcon fontSize="small" /> : <CheckCircleOutlineRoundedIcon fontSize="small" />}</ListItemIcon>
          <ListItemText primary={active ? 'Suspend' : 'Reactivate'} />
        </MenuItem>
      </Menu>
    </Card>
  );
}

export const AdminUsersPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const roleFilter = searchParams.get('role') ?? '';
  // ?search= (e.g. from the global search) pre-fills the search, so that person's account is listed.
  const linkedSearch = searchParams.get('search') ?? '';
  const [search, setSearch] = useState(linkedSearch);
  useEffect(() => { if (linkedSearch) setSearch(linkedSearch); }, [linkedSearch]);
  const { showToast } = useToast();

  const { data, loading, error, refetch } = useApiQuery(
    () => adminApi.listUsers({ role: roleFilter || undefined, search: search || undefined }),
    [roleFilter, search],
  );
  const { data: tiers } = useApiQuery(() => adminApi.listTiers());

  const users = data ?? [];
  const tierOptions = tiers ?? [];

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [systemsFor, setSystemsFor] = useState(null);
  const [accessFor, setAccessFor] = useState(null);
  const [impersonateFor, setImpersonateFor] = useState(null);
  const { user: viewer } = useAuth();
  const canViewAs = (viewer?.permissions ?? []).includes('users.view_as');
  const isPhone = useMediaQuery(useTheme().breakpoints.down('sm'), { noSsr: true });

  const handleTierChange = async (user, tierKey) => {
    try {
      await adminApi.updateUser(user.id, { tierKey });
      showToast(`${user.fullName} moved to the ${tierKey} tier.`);
      refetch();
    } catch (caught) {
      showToast(caught?.message ?? 'The tier could not be changed.');
    }
  };

  const handleStatusToggle = async (user) => {
    const next = user.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    try {
      await adminApi.updateUser(user.id, { status: next });
      showToast(`${user.fullName} is now ${next.toLowerCase()}.`);
      refetch();
    } catch (caught) {
      showToast(caught?.message ?? 'The status could not be changed.');
    }
  };


  return (
    <Box>
      <PageHeader
        title="Users & Roles"
        description="One row per person. Community roles are relationships backed by a record; administrative roles are what the person may manage. Open Access to manage an account's roles, records and sign-in."
        actions={
          <Button variant="primary" size="sm" icon={PersonAddAlt1OutlinedIcon} onClick={() => setIsCreateOpen(true)}>
            Add user
          </Button>
        }
      />

      <Stack spacing={2.5}>
        {/* Filters */}
        <Stack direction={{ xs: 'column', md: 'row' }} alignItems={{ xs: 'stretch', md: 'center' }} spacing={1.5}>
          <TextField
            placeholder="Search name or email"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            inputProps={{ 'aria-label': 'Search users' }}
            sx={{ maxWidth: { md: 360 } }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchRoundedIcon sx={{ fontSize: 19, color: 'grey.400' }} />
                </InputAdornment>
              ),
            }}
          />
          {isPhone ? (
            // Phones: five roles do not fit one row of chips, so the same filter is a full-width select.
            <TextField
              select
              size="small"
              label="Role"
              value={roleFilter || 'all'}
              onChange={(e) => (e.target.value !== 'all' ? setSearchParams({ role: e.target.value }) : setSearchParams({}))}
              SelectProps={{ native: true }}
              InputLabelProps={{ shrink: true }}
            >
              {['', ...ROLES].map((role) => <option key={role || 'all'} value={role || 'all'}>{role ? ROLE_LABEL[role] : 'All roles'}</option>)}
            </TextField>
          ) : (
            <FilterChips
              ariaLabel="Filter by role"
              value={roleFilter || 'all'}
              onChange={(id) => (id !== 'all' ? setSearchParams({ role: id }) : setSearchParams({}))}
              options={['', ...ROLES].map((role) => ({ id: role || 'all', label: role ? ROLE_LABEL[role] : 'All roles' }))}
            />
          )}
        </Stack>

        <DataState
          loading={loading}
          error={error}
          onRetry={refetch}
          loadingLabel="Loading users…"
          isEmpty={users.length === 0}
          emptyTitle="No users match"
          emptyMessage="Adjust the search or role filter."
        >
          {() => (isPhone ? (
            <Stack spacing={1.5}>
              {users.map((user) => (
                <MobileUserCard
                  key={user.id}
                  user={user}
                  tierOptions={tierOptions}
                  offer={viewAsOffer(user, { viewerId: viewer?.id, canViewAs })}
                  onTier={(tierKey) => handleTierChange(user, tierKey)}
                  onAccess={() => setAccessFor(user.id)}
                  onSystems={() => setSystemsFor(user.id)}
                  onImpersonate={() => setImpersonateFor(user.id)}
                  onStatus={() => handleStatusToggle(user)}
                />
              ))}
            </Stack>
          ) : (
            <Card>
              <ResponsiveTableContainer sx={{ borderRadius: 0 }}>
                <Table sx={{ minWidth: 820 }}>
                  <TableHead>
                    <TableRow>
                      {['User', 'Roles', 'Identifier', 'Student tier', 'Status', ''].map((heading, index) => (
                        <TableCell key={index} align={index === 5 ? 'right' : 'left'}>{heading}</TableCell>
                      ))}
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {users.map((user) => (
                      <TableRow key={user.id} hover>
                        <TableCell>
                          <Stack direction="row" alignItems="center" spacing={1.5}>
                            <Avatar sx={{ width: 34, height: 34, fontSize: '0.8125rem', bgcolor: 'primary.lighter', color: 'primary.dark' }}>
                              {user.fullName?.split(' ').map((part) => part.charAt(0)).slice(0, 2).join('')}
                            </Avatar>
                            <Box sx={{ minWidth: 0 }}>
                              <Typography variant="body2" fontWeight={600}>{user.fullName}</Typography>
                              <Typography variant="caption">{user.email}</Typography>
                            </Box>
                          </Stack>
                        </TableCell>
                        <TableCell>
                          <Stack direction="row" useFlexGap flexWrap="wrap" spacing={0.5}>
                            {(user.roleDetails ?? user.roles.map((key) => ({ key, category: key === 'ADMIN' ? 'ADMINISTRATIVE' : 'COMMUNITY', status: 'ACTIVE' }))).map((role) => (
                              <Badge
                                key={role.key}
                                variant={role.status !== 'ACTIVE' ? 'warning' : role.category === 'ADMINISTRATIVE' ? 'purple' : role.key === 'FACULTY' ? 'primary' : 'neutral'}
                                dot={role.status !== 'ACTIVE'}
                              >
                                {ROLE_LABEL[role.key] ?? role.key}{role.status !== 'ACTIVE' ? ` · ${ROLE_STATUS_HINT[role.status] ?? role.status.toLowerCase()}` : ''}
                              </Badge>
                            ))}
                          </Stack>
                        </TableCell>
                        <TableCell sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
                          {user.studentNumber ?? user.employeeNumber ?? '—'}
                        </TableCell>
                        <TableCell>
                          {user.roles.includes('STUDENT') ? (
                            <TextField
                              select
                              value={user.tier?.key ?? ''}
                              onChange={(e) => handleTierChange(user, e.target.value)}
                              SelectProps={{ native: true }}
                              inputProps={{ 'aria-label': `Student tier for ${user.fullName}` }}
                              sx={{ minWidth: 150, '& .MuiNativeSelect-select': { py: 0.75, fontSize: '0.8125rem' } }}
                            >
                              {tierOptions.map((tier) => (
                                <option key={tier.key} value={tier.key}>{tier.name}</option>
                              ))}
                            </TextField>
                          ) : (
                            <Typography variant="body2" color="text.secondary">n/a</Typography>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={user.status === 'ACTIVE' ? 'success' : 'warning'} dot>{user.status}</Badge>
                        </TableCell>
                        <TableCell align="right">
                          {/* Impersonate sits before the existing actions on one line when there is room, and just above
                              them when there is not, so it never pushes Access / Systems / Suspend out of view. */}
                          <Stack direction="row" useFlexGap flexWrap="wrap" justifyContent="flex-end" alignItems="center" rowGap={0.25}>
                            <ImpersonateAction offer={viewAsOffer(user, { viewerId: viewer?.id, canViewAs })} name={user.fullName} onOpen={() => setImpersonateFor(user.id)} />
                            <Box sx={{ whiteSpace: 'nowrap' }}>
                              <Button variant="ghost" size="sm" onClick={() => setAccessFor(user.id)}>Access</Button>
                              <Button variant="ghost" size="sm" onClick={() => setSystemsFor(user.id)}>Systems</Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleStatusToggle(user)}
                                sx={user.status === 'ACTIVE' ? { color: 'error.main', '&:hover': { bgcolor: 'error.lighter' } } : { color: 'success.main', '&:hover': { bgcolor: 'success.lighter' } }}
                              >
                                {user.status === 'ACTIVE' ? 'Suspend' : 'Reactivate'}
                              </Button>
                            </Box>
                          </Stack>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ResponsiveTableContainer>
            </Card>
          ))}
        </DataState>
      </Stack>

      <OnboardPersonDialog open={isCreateOpen} onClose={() => setIsCreateOpen(false)} onDone={refetch} tiers={tierOptions} />
      {systemsFor && <PersonSystemsDialog userId={systemsFor} onClose={() => setSystemsFor(null)} />}
      {impersonateFor && <ImpersonateDialog userId={impersonateFor} onClose={() => setImpersonateFor(null)} />}
      {accessFor && <AccountAccessDrawer userId={accessFor} tiers={tierOptions} onClose={() => setAccessFor(null)} onChanged={refetch} />}
    </Box>
  );
};

export default AdminUsersPage;
