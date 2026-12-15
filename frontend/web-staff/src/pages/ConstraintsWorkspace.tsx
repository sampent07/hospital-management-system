import { useState } from 'react';
import { getAccountRole } from '../utils/adminApi';
import { managementText as t } from '../utils/adminResources';
import { AdminRecords } from './AdminRecords';

export function ConstraintsWorkspace({accountId,revision}:{accountId:string;revision:number}) {
  const technical = getAccountRole() === 'SYSTEM_ADMIN';
  const [tiers,setTiers] = useState(false);
  return <><div className="period-switch enterprise-phases" role="tablist"><button role="tab" aria-selected={technical} disabled={!technical}>{t.techTab}</button><button role="tab" aria-selected={!technical} disabled={technical}>{t.packageTab}</button></div>{!technical && <div className="period-switch enterprise-phases"><button aria-pressed={!tiers} onClick={()=>setTiers(false)}>{t.rules}</button><button aria-pressed={tiers} onClick={()=>setTiers(true)}>{t.tiers}</button></div>}<AdminRecords key={String(tiers)} resource={tiers?'package-tiers':'constraints'} accountId={accountId} revision={revision}/></>;
}
