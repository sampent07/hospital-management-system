import { useState } from 'react';
import { AdminRecords } from './AdminRecords';
import { managementText as t } from '../utils/adminResources';

export function ConstraintsWorkspace({ role, accountId, revision }: { role: string; accountId: string; revision: number }) {
  const [tab, setTab] = useState<'STEP' | 'PACKAGE_RULES'>(role === 'HOSPITAL_MANAGER' ? 'PACKAGE_RULES' : 'STEP');
  const scopes = tab === 'STEP' ? ['STEP'] : ['PACKAGE', 'TIER', 'STEP_PACKAGE'];
  return <>
    {role === 'ADMIN' && <div className="period-switch enterprise-phases" role="tablist" aria-label={t.rules}>
      <button role="tab" aria-selected={tab === 'STEP'} onClick={() => setTab('STEP')}>{t.techTab}</button>
      <button role="tab" aria-selected={tab === 'PACKAGE_RULES'} onClick={() => setTab('PACKAGE_RULES')}>{t.packageTab}</button>
    </div>}
    <AdminRecords key={tab} resource="constraints" accountId={accountId} revision={revision} initialScope={tab} allowedConstraintScopes={scopes}/>
  </>;
}
