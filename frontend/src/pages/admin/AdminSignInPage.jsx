import React, { useState } from 'react';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import TextField from '@mui/material/TextField';
import Alert from '@mui/material/Alert';
import Switch from '@mui/material/Switch';
import FormControlLabel from '@mui/material/FormControlLabel';
import Table from '@mui/material/Table';
import TableHead from '@mui/material/TableHead';
import TableBody from '@mui/material/TableBody';
import TableRow from '@mui/material/TableRow';
import TableCell from '@mui/material/TableCell';
import { ResponsiveTableContainer } from '../../components/common/ResponsiveTable';
import AddRoundedIcon from '@mui/icons-material/AddRounded';
import Paper from '@mui/material/Paper';
import Divider from '@mui/material/Divider';
import { useTheme } from '@mui/material/styles';
import useMediaQuery from '@mui/material/useMediaQuery';
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded';
import { useApiQuery } from '../../hooks/useApiQuery';
import { adminApi } from '../../services/api';
import { PageHeader } from '../../components/common/PageHeader';
import { Badge } from '../../components/common/Badge';
import { Button } from '../../components/common/Button';
import { Modal } from '../../components/common/Modal';
import { DataState } from '../../components/common/DataState';
import { useToast } from '../../components/common/Toast';

const TARGETS = [
  { key: 'STUDENT', label: 'Student', note: 'granted only with the verified student record' },
  { key: 'FACULTY', label: 'Faculty', note: 'granted only with the verified faculty record' },
  { key: 'STAFF', label: 'Staff', note: 'granted only with a staff record, or under the staff policy below' },
];
const label = (key) => TARGETS.find((t) => t.key === key)?.label ?? key;
const errorText = (caught, fallback) => caught?.details?.fieldErrors ? Object.values(caught.details.fieldErrors).join(' ') : caught?.message ?? fallback;
// Phones get a sectioned layout of the same information and actions; from `sm` up the page is unchanged.
const usePhone = () => useMediaQuery(useTheme().breakpoints.down('sm'), { noSsr: true });
const overline = { display: 'block', fontSize: '0.6875rem', fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase', color: 'text.secondary' };
const mono = { fontFamily: 'monospace', fontSize: '0.8125rem', overflowWrap: 'anywhere', wordBreak: 'break-word' };

function PhoneRuleList({ rules, provider, act }) {
  if (!rules.length) return <Typography variant="body2" color="text.secondary">No rules yet: this sign-in gives no community roles; accounts keep only the roles assigned in the portal.</Typography>;
  return (
    <Stack spacing={1}>
      {rules.map((rule) => (
        <Paper key={rule.id} variant="outlined" sx={{ p: 1.5, borderRadius: 2.5 }}>
          <Stack direction="row" alignItems="flex-start" spacing={1}>
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography sx={{ ...mono, fontSize: '0.75rem', color: 'text.secondary' }}>{rule.claim}</Typography>
              <Typography sx={{ ...mono, fontWeight: 600, mt: 0.25 }}>= {rule.externalValue}</Typography>
            </Box>
            <Switch checked={rule.enabled} onChange={(e) => act(() => adminApi.updateMapping(provider.id, rule.id, { enabled: e.target.checked }), e.target.checked ? 'Rule enabled.' : 'Rule disabled.')} inputProps={{ 'aria-label': `Rule ${rule.externalValue} active` }} />
          </Stack>
          <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mt: 1 }}>
            <Stack direction="row" alignItems="center" spacing={0.75}>
              <ArrowForwardRoundedIcon sx={{ fontSize: 16, color: 'text.disabled' }} />
              <Badge variant="primary">{label(rule.targetRole)}</Badge>
              {!rule.enabled && <Typography variant="caption" color="text.secondary">inactive</Typography>}
            </Stack>
            <Button variant="ghost" size="sm" sx={{ color: 'error.main' }} onClick={() => act(() => adminApi.deleteMapping(provider.id, rule.id), 'Rule removed.')}>Remove</Button>
          </Stack>
        </Paper>
      ))}
    </Stack>
  );
}

const EMPTY = { key: '', displayName: '', issuer: '', clientId: '', clientSecretEnv: '', scopes: 'openid email profile', studentIdClaim: 'student_number', employeeIdClaim: 'employee_number', allowInsecureHttp: false };

function ProviderDialog({ provider, onClose, onSaved }) {
  const [form, setForm] = useState(provider ? { ...EMPTY, ...provider, clientSecretEnv: provider.clientSecretEnv ?? '' } : EMPTY);
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const save = async () => {
    setError(null);
    const body = { displayName: form.displayName, issuer: form.issuer, clientId: form.clientId, clientSecretEnv: form.clientSecretEnv || null, scopes: form.scopes, studentIdClaim: form.studentIdClaim || null, employeeIdClaim: form.employeeIdClaim || null, allowInsecureHttp: form.allowInsecureHttp };
    try {
      if (provider) await adminApi.updateIdentityProvider(provider.id, body);
      else await adminApi.createIdentityProvider({ ...body, key: form.key });
      onSaved();
    } catch (caught) {
      setError(errorText(caught, 'The sign-in option could not be saved.'));
    }
  };
  return (
    <Modal isOpen onClose={onClose} title={provider ? `Edit ${provider.displayName}` : 'Add a sign-in option'} subtitle="An OpenID Connect provider: Keycloak, or the university's own." footer={<Stack direction="row" spacing={1} justifyContent="flex-end"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></Stack>}>
      <Stack spacing={1.75}>
        {!provider && <TextField size="small" label="Key (used in sign-in links)" value={form.key} onChange={set('key')} helperText="Lowercase letters, digits and dashes, e.g. feddrick-sso. Cannot be changed later." />}
        <TextField size="small" label="Button name" value={form.displayName} onChange={set('displayName')} helperText={'Shown as "Sign in with …"'} />
        <TextField size="small" label="Issuer URL" value={form.issuer} onChange={set('issuer')} helperText="e.g. https://sso.feddrick.edu/realms/feddrick" />
        <TextField size="small" label="Client id" value={form.clientId} onChange={set('clientId')} />
        <TextField size="small" label="Server variable holding the client secret" value={form.clientSecretEnv} onChange={set('clientSecretEnv')} helperText="The secret itself never goes here. Set it on the server as OIDC_CLIENT_SECRET_<NAME> and enter that name." />
        <TextField size="small" label="Student number claim" value={form.studentIdClaim ?? ''} onChange={set('studentIdClaim')} />
        <TextField size="small" label="Employee number claim" value={form.employeeIdClaim ?? ''} onChange={set('employeeIdClaim')} />
        <FormControlLabel control={<Switch checked={Boolean(form.allowInsecureHttp)} onChange={set('allowInsecureHttp')} />} label="Development provider over plain http (refused in production)" />
        {error && <Alert severity="error" role="alert">{error}</Alert>}
      </Stack>
    </Modal>
  );
}

function MappingRules({ provider }) {
  const { showToast } = useToast();
  const isPhone = usePhone();
  const { data, loading, error, refetch } = useApiQuery(() => adminApi.listMappings(provider.id), [provider.id]);
  const [draft, setDraft] = useState({ claim: 'realm_access.roles', externalValue: '', targetRole: 'STUDENT' });
  const [claimsText, setClaimsText] = useState('{\n  "realm_access": { "roles": ["learner", "employee"] }\n}');
  const [preview, setPreview] = useState(null);
  const act = async (fn, message) => {
    try { await fn(); showToast(message); refetch(); } catch (caught) { showToast(errorText(caught, 'The rule could not be saved.')); }
  };
  const runPreview = async () => {
    try { setPreview(await adminApi.previewMapping(provider.id, JSON.parse(claimsText))); } catch (caught) { setPreview({ error: caught instanceof SyntaxError ? 'The sample is not valid JSON.' : errorText(caught, 'Preview failed.') }); }
  };
  return (
    <Stack spacing={1.5}>
      <DataState loading={loading} error={error} onRetry={refetch} isEmpty={false}>
        {() => (isPhone ? <PhoneRuleList rules={data ?? []} provider={provider} act={act} /> : (
          <ResponsiveTableContainer flush>
            <Table size="small" aria-label={`${provider.displayName} role mapping rules`}>
              <TableHead><TableRow><TableCell>Claim</TableCell><TableCell>Value from the university</TableCell><TableCell>EdunexusAI role</TableCell><TableCell>Active</TableCell><TableCell /></TableRow></TableHead>
              <TableBody>
                {(data ?? []).map((rule) => (
                  <TableRow key={rule.id}>
                    <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>{rule.claim}</TableCell>
                    <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.8rem' }}>{rule.externalValue}</TableCell>
                    <TableCell><Badge variant="primary">{label(rule.targetRole)}</Badge></TableCell>
                    <TableCell><Switch size="small" checked={rule.enabled} onChange={(e) => act(() => adminApi.updateMapping(provider.id, rule.id, { enabled: e.target.checked }), e.target.checked ? 'Rule enabled.' : 'Rule disabled.')} inputProps={{ 'aria-label': `Rule ${rule.externalValue} active` }} /></TableCell>
                    <TableCell align="right"><Button variant="ghost" size="sm" sx={{ color: 'error.main' }} onClick={() => act(() => adminApi.deleteMapping(provider.id, rule.id), 'Rule removed.')}>Remove</Button></TableCell>
                  </TableRow>
                ))}
                {!(data ?? []).length && <TableRow><TableCell colSpan={5}><Typography variant="body2" color="text.secondary">No rules yet: this sign-in gives no community roles; accounts keep only the roles assigned in the portal.</Typography></TableCell></TableRow>}
              </TableBody>
            </Table>
          </ResponsiveTableContainer>
        ))}
      </DataState>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={1} alignItems={{ md: 'flex-start' }}>
        <TextField size="small" label="Claim" value={draft.claim} onChange={(e) => setDraft((d) => ({ ...d, claim: e.target.value }))} sx={{ minWidth: 190 }} />
        <TextField size="small" label="Value" value={draft.externalValue} onChange={(e) => setDraft((d) => ({ ...d, externalValue: e.target.value }))} sx={{ minWidth: 160 }} />
        <TextField size="small" select label="Gives" value={draft.targetRole} onChange={(e) => setDraft((d) => ({ ...d, targetRole: e.target.value }))} SelectProps={{ native: true }} sx={{ minWidth: 130 }} helperText={TARGETS.find((t) => t.key === draft.targetRole)?.note}>
          {TARGETS.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
        </TextField>
        <Button size="sm" variant="secondary" icon={AddRoundedIcon} fullWidth={isPhone} disabled={!draft.externalValue.trim()} onClick={() => act(() => adminApi.createMapping(provider.id, draft), 'Rule added.').then(() => setDraft((d) => ({ ...d, externalValue: '' })))}>Add rule</Button>
      </Stack>
      <Box>
        <Typography variant="subtitle2" sx={{ mb: 0.5 }}>Try it</Typography>
        <Typography variant="caption" color="text.secondary" component="p" sx={{ mb: 1 }}>Paste sample claims from this provider to see which roles the rules would give. Nothing is saved; records are still checked at real sign-in.</Typography>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5}>
          <TextField multiline minRows={4} value={claimsText} onChange={(e) => setClaimsText(e.target.value)} sx={{ flex: 1, '& textarea': { fontFamily: 'monospace', fontSize: '0.8rem' } }} inputProps={{ 'aria-label': 'Sample claims (JSON)' }} />
          <Stack spacing={1} sx={{ flex: 1 }}>
            <Box><Button size="sm" variant="secondary" onClick={runPreview}>Preview</Button></Box>
            {preview?.error && <Alert severity="error">{preview.error}</Alert>}
            {preview && !preview.error && (
              <Box>
                <Typography variant="body2">Would map to: {Object.keys(preview.mapped).map(label).join(', ') || 'no role'}</Typography>
                {preview.unknown.length > 0 && <Typography variant="body2" color="text.secondary">Unmapped (grant nothing): {preview.unknown.join(', ')}</Typography>}
                <Typography variant="caption" color="text.secondary">{preview.note}</Typography>
              </Box>
            )}
          </Stack>
        </Stack>
      </Box>
    </Stack>
  );
}


const testText = (result) => (result.ok ? `Reachable. Sign-in ${result.authorization ? '✓' : '✗'} · token ${result.token ? '✓' : '✗'} · sign-out ${result.endSession ? '✓' : '✗'} · PKCE S256 ${result.pkceS256 ? '✓' : '✗'}` : result.error);

/** Phones only: one sign-in option in clear sections (status, connection details, settings, actions, rules). */
function PhoneProviderCard({ provider, test, onTest, onEdit, toggle }) {
  const details = [
    ['Issuer URL', provider.issuer],
    ['Client id', provider.clientId],
    ['Key', provider.key],
    ['Student number claim', provider.studentIdClaim ?? '—'],
    ['Employee number claim', provider.employeeIdClaim ?? '—'],
    ['Secret variable', provider.clientSecretEnv ?? 'none'],
  ];
  const settings = [
    { key: 'staff', checked: provider.employeeIdEstablishesStaff, title: 'Staff policy', text: 'The employee number from this sign-in establishes a staff record.', onChange: (checked) => toggle(provider, { employeeIdEstablishesStaff: checked }, 'Staff policy updated.') },
    { key: 'jit', checked: Boolean(provider.jitProvisioning), title: 'Create accounts at first sign-in', text: <>From the person's CampusCore record (needs CampusCore <code>people:read</code>).</>, onChange: (checked) => toggle(provider, { jitProvisioning: checked }, checked ? 'Accounts are now created at first sign-in.' : 'Accounts are no longer created at first sign-in.') },
  ];
  return (
    <Card component="article" aria-label={provider.displayName} sx={{ p: 2 }}>
      <Typography variant="h6" component="h2" sx={{ fontSize: '1.0625rem', lineHeight: 1.3 }}>{provider.displayName}</Typography>
      <Stack direction="row" useFlexGap flexWrap="wrap" spacing={0.75} sx={{ mt: 1 }}>
        <Badge variant={provider.enabled ? 'success' : 'neutral'} dot>{provider.enabled ? 'On the sign-in page' : 'Off'}</Badge>
        <Badge variant={provider.secretConfigured ? 'success' : 'warning'}>{provider.secretConfigured ? 'Client secret set on the server' : 'Client secret missing on the server'}</Badge>
        {provider.allowInsecureHttp && <Badge variant="warning">Development (http)</Badge>}
      </Stack>

      <Typography variant="subtitle2" component="h3" sx={{ mt: 2.25, mb: 1 }}>Connection</Typography>
      <Box component="dl" sx={{ m: 0, p: 1.5, borderRadius: 2, bgcolor: 'grey.50', border: 1, borderColor: 'divider', display: 'grid', gap: 1.25 }}>
        {details.map(([name, value]) => (
          <Box key={name} sx={{ minWidth: 0 }}>
            <Typography component="dt" sx={overline}>{name}</Typography>
            <Typography component="dd" sx={{ ...mono, m: 0, mt: 0.25, color: 'text.primary' }}>{value}</Typography>
          </Box>
        ))}
      </Box>

      <Typography variant="subtitle2" component="h3" sx={{ mt: 2.25, mb: 0.5 }}>Settings</Typography>
      <Stack divider={<Divider flexItem />}>
        {settings.map((setting) => (
          <Stack key={setting.key} component="label" direction="row" alignItems="flex-start" justifyContent="space-between" spacing={1.5} sx={{ py: 1.25, cursor: 'pointer' }}>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>{setting.title}</Typography>
              <Typography variant="caption" color="text.secondary" component="p" sx={{ lineHeight: 1.45, mt: 0.25 }}>{setting.text}</Typography>
            </Box>
            <Switch checked={setting.checked} onChange={(e) => setting.onChange(e.target.checked)} sx={{ flexShrink: 0, mt: -0.5 }} />
          </Stack>
        ))}
      </Stack>

      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 1, mt: 1.5 }}>
        <Button size="sm" variant="secondary" onClick={onTest} loading={test?.running} sx={{ gridColumn: '1 / -1' }}>Test connection</Button>
        <Button size="sm" variant="secondary" onClick={onEdit}>Edit</Button>
        <Button size="sm" variant={provider.enabled ? 'secondary' : 'primary'} onClick={() => toggle(provider, { enabled: !provider.enabled }, provider.enabled ? 'Removed from the sign-in page.' : 'Shown on the sign-in page.')} sx={provider.enabled ? { color: 'error.main' } : undefined}>{provider.enabled ? 'Turn off' : 'Turn on'}</Button>
      </Box>
      {test && !test.running && <Alert severity={test.ok ? 'success' : 'error'} sx={{ mt: 1.5 }}>{testText(test)}</Alert>}

      <Divider sx={{ mt: 2.25, mb: 2 }} />
      <Typography variant="subtitle1" component="h3" sx={{ mb: 1.25, fontWeight: 600 }}>Role mapping rules</Typography>
      <MappingRules provider={provider} />
    </Card>
  );
}

/**
 * Institutional sign-in and role mapping. Each university uses its own role names; the rules here
 * translate them into EdunexusAI community roles, as evidence that is honoured only with the
 * person's verified record. Administrative roles are never granted by a sign-in (Users & Roles), and
 * which widgets a role sees is Widget Entitlements.
 */
export const AdminSignInPage = () => {
  const { showToast } = useToast();
  const { data, loading, error, refetch } = useApiQuery(() => adminApi.listIdentityProviders());
  const [editing, setEditing] = useState(null); // provider or {} for new
  const [tests, setTests] = useState({});
  const isPhone = usePhone();

  const toggle = async (provider, patch, message) => {
    try { await adminApi.updateIdentityProvider(provider.id, patch); showToast(message); refetch(); } catch (caught) { showToast(errorText(caught, 'The change could not be saved.')); }
  };
  const test = async (provider) => {
    setTests((t) => ({ ...t, [provider.id]: { running: true } }));
    try {
      const result = await adminApi.testIdentityProvider(provider.id);
      setTests((t) => ({ ...t, [provider.id]: result }));
    } catch (caught) {
      setTests((t) => ({ ...t, [provider.id]: { ok: false, error: caught.message } }));
    }
  };

  return (
    <Box>
      <PageHeader
        title="Sign-in & role mapping"
        description="Your university's sign-in options, and how the roles it sends become EdunexusAI community roles."
        actions={<Button variant="primary" size="sm" icon={AddRoundedIcon} onClick={() => setEditing({})}>Add sign-in option</Button>}
      />
      <Stack spacing={2.5}>
        <Alert severity="info">
          A university sign-in only proves who the person is and suggests community roles. Student and Faculty are granted only with the person&apos;s verified CampusCore record; administrator access is never granted by a sign-in (assign it in Users &amp; Roles); which widgets each role sees is set in Widget Entitlements.
        </Alert>
        <DataState loading={loading} error={error} onRetry={refetch} isEmpty={(data ?? []).length === 0} emptyTitle="No sign-in options yet" emptyMessage="People sign in with their portal password until you add your university's identity provider.">
          {() => (data ?? []).map((provider) => (isPhone ? (
            <PhoneProviderCard key={provider.id} provider={provider} test={tests[provider.id]} onTest={() => test(provider)} onEdit={() => setEditing(provider)} toggle={toggle} />
          ) : (
            <Card key={provider.id} sx={{ p: { xs: 2, sm: 2.5 } }}>
              <Stack direction={{ xs: 'column', md: 'row' }} justifyContent="space-between" spacing={1.5}>
                <Box sx={{ minWidth: 0 }}>
                  <Stack direction="row" spacing={1} alignItems="center" useFlexGap flexWrap="wrap">
                    <Typography variant="h6" component="h2">{provider.displayName}</Typography>
                    <Badge variant={provider.enabled ? 'success' : 'neutral'} dot>{provider.enabled ? 'On the sign-in page' : 'Off'}</Badge>
                    <Badge variant={provider.secretConfigured ? 'success' : 'warning'}>{provider.secretConfigured ? 'Client secret set on the server' : 'Client secret missing on the server'}</Badge>
                    {provider.allowInsecureHttp && <Badge variant="warning">Development (http)</Badge>}
                  </Stack>
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, wordBreak: 'break-all' }}>{provider.issuer} · client {provider.clientId} · key {provider.key}</Typography>
                  <Typography variant="caption" color="text.secondary">Institutional IDs from claims: student <code>{provider.studentIdClaim ?? '—'}</code>, employee <code>{provider.employeeIdClaim ?? '—'}</code>. Secret variable: <code>{provider.clientSecretEnv ?? 'none'}</code></Typography>
                  <FormControlLabel sx={{ display: 'flex', mt: 0.5 }} control={<Switch size="small" checked={provider.employeeIdEstablishesStaff} onChange={(e) => toggle(provider, { employeeIdEstablishesStaff: e.target.checked }, 'Staff policy updated.')} />} label={<Typography variant="body2">Staff policy: the employee number from this sign-in establishes a staff record</Typography>} />
                  <FormControlLabel sx={{ display: 'flex', mt: { xs: 1, sm: 0 } }} control={<Switch size="small" checked={Boolean(provider.jitProvisioning)} onChange={(e) => toggle(provider, { jitProvisioning: e.target.checked }, e.target.checked ? 'Accounts are now created at first sign-in.' : 'Accounts are no longer created at first sign-in.')} />} label={<Typography variant="body2">Create portal accounts at first sign-in, from the person's CampusCore record (needs CampusCore <code>people:read</code>)</Typography>} />
                </Box>
                <Stack direction="row" spacing={1} alignItems="flex-start" flexShrink={0}>
                  <Button size="sm" variant="secondary" onClick={() => test(provider)}>Test connection</Button>
                  <Button size="sm" variant="secondary" onClick={() => setEditing(provider)}>Edit</Button>
                  <Button size="sm" variant={provider.enabled ? 'ghost' : 'primary'} onClick={() => toggle(provider, { enabled: !provider.enabled }, provider.enabled ? 'Removed from the sign-in page.' : 'Shown on the sign-in page.')}>{provider.enabled ? 'Turn off' : 'Turn on'}</Button>
                </Stack>
              </Stack>
              {tests[provider.id] && !tests[provider.id].running && (
                <Alert severity={tests[provider.id].ok ? 'success' : 'error'} sx={{ mt: 1.5 }}>
                  {tests[provider.id].ok ? `Reachable. Sign-in ${tests[provider.id].authorization ? '✓' : '✗'} · token ${tests[provider.id].token ? '✓' : '✗'} · sign-out ${tests[provider.id].endSession ? '✓' : '✗'} · PKCE S256 ${tests[provider.id].pkceS256 ? '✓' : '✗'}` : tests[provider.id].error}
                </Alert>
              )}
              <Typography variant="subtitle1" component="h3" sx={{ mt: 2.5, mb: 1 }}>Role mapping rules</Typography>
              <MappingRules provider={provider} />
            </Card>
          )))}
        </DataState>
      </Stack>
      {editing && <ProviderDialog provider={editing.id ? editing : null} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); showToast('Sign-in option saved.'); refetch(); }} />}
    </Box>
  );
};

export default AdminSignInPage;
