import {CompanyBatches} from './CompanyBatches';
import {AccountVerifiedChange} from '../components/AccountVerifiedChange';
import {useCallback,useEffect,useRef,useState} from 'react';
import {Building2,LogOut} from 'lucide-react';
import type {CompanyAccountProfile,RecordPage} from '../types/admin-api';
import {api} from '../utils/adminApi';
import {companyAccountText as t,vi} from '../utils/adminResources';
import {displayValue,fieldLabel} from '../utils/adminFormat';
import {ErrorPanel,Loading,StatusBadge} from '../components/AdminUI';
import {CompanyOnlineRegistration} from '../components/CompanyOnlineRegistration';

export function CompanyHome({onLogout}:{onLogout:()=>Promise<void>}){
 const [profile,setProfile]=useState<CompanyAccountProfile>();const [data,setData]=useState<RecordPage>();
 const [page,setPage]=useState(1);const [tab,setTab]=useState<'package-requests'|'registrations'>('package-requests');
 const [loading,setLoading]=useState(true);const [error,setError]=useState('');const [open,setOpen]=useState(false);
 const controller=useRef<AbortController>();
 const refresh=useCallback(async()=>{controller.current?.abort();const request=new AbortController();controller.current=request;setLoading(true);setError('');try{const [p,d]=await Promise.all([api<CompanyAccountProfile>('/company-account/me',{signal:request.signal}),api<RecordPage>(`/company-account/${tab}?page=${page}&page_size=12`,{signal:request.signal})]);if(!request.signal.aborted){setProfile(p);setData(d);}}catch(err){if(!request.signal.aborted){setError(err instanceof Error?err.message:vi.error);setData(undefined);}}finally{if(!request.signal.aborted)setLoading(false);}},[page,tab]);
 useEffect(()=>{void refresh();const focus=()=>void refresh();window.addEventListener('focus',focus);return()=>{controller.current?.abort();window.removeEventListener('focus',focus);};},[refresh]);
 return <div className="admin-root staff-profile-page"><header className="admin-header"><strong>{vi.brand} · {t.home}</strong><button className="icon-button logout-button" aria-label={vi.logout} onClick={()=>void onLogout()}><LogOut size={20}/></button></header><main className="panel staff-profile-panel"><Building2 size={28}/><h1>{t.home}</h1>{error&&<ErrorPanel message={error} retry={refresh}/>} {profile&&<><dl className="detail-list">{Object.entries({...profile.account,...Object.fromEntries(Object.entries(profile.company).filter(([key])=>['name','tax_code','contact_person','phone_number','email','address'].includes(key)))}).map(([key,value])=><div key={key}><dt>{key==='name'?t.companyName:fieldLabel(key)}</dt><dd>{displayValue(key,value)}</dd></div>)}</dl><div className="heading-actions"><button className="primary-button" disabled={profile.company.status!=='ACTIVE'} onClick={()=>setOpen(true)}>{t.requestPackage}</button><button className="secondary-button" onClick={()=>void refresh()} disabled={loading}>{vi.refresh}</button></div></>}
 <nav className="heading-actions" aria-label={t.home}>{(['package-requests','registrations'] as const).map(key=><button key={key} className={tab===key?'primary-button':'secondary-button'} aria-pressed={tab===key} onClick={()=>{setTab(key);setPage(1);}}>{key==='package-requests'?t.requests:t.registrations}</button>)}</nav>
 {loading?<Loading/>:data&&!data.items.length?<p>{vi.empty}</p>:data&&<div className="table-scroll"><table><thead><tr>{['package_id','quantity_registered','valid_from','valid_to','status','review_note'].map(key=><th key={key}>{fieldLabel(key)}</th>)}</tr></thead><tbody>{data.items.map(row=><tr key={String(row.id)}>{['package_id','quantity_registered','valid_from','valid_to','status','review_note'].map(key=><td key={key}>{key==='status'?<StatusBadge value={String(row.status)}/>:displayValue(key,row[`${key}_label`]||row[key])}</td>)}</tr>)}</tbody></table></div>}
 <div className="pagination"><button className="secondary-button" disabled={loading||page===1} onClick={()=>setPage(v=>v-1)}>{vi.previous}</button><span>{vi.page} {page}</span><button className="secondary-button" disabled={loading||page*12>=(data?.total||0)} onClick={()=>setPage(v=>v+1)}>{vi.next}</button></div>
 <AccountVerifiedChange onVerified={()=>void onLogout()}/>{profile&&<CompanyBatches companyId={String(profile.company.id)}/ >}{open&&profile&&<CompanyOnlineRegistration company={profile.company} onClose={()=>{setOpen(false);void refresh();}}/>}</main></div>;
}
