import { AdminDashboard } from './AdminDashboard';
import { useEffect, useState, type FormEvent } from 'react';
import type { BusinessSummary, CapacityRow, SystemHealthResponse } from '../types/admin-api';
import { api } from '../utils/adminApi';
import { managementText as t, resources, vi } from '../utils/adminResources';
import { ErrorPanel, Loading } from '../components/AdminUI';
import { formatFacilityDateTime } from '../utils/formatTime';
const amount = (value:number) => new Intl.NumberFormat('vi-VN',{style:'currency',currency:'VND',maximumFractionDigits:0}).format(value);

export function CapacityTable({rows}:{rows:CapacityRow[]}) {
  return <section className="panel business-capacity"><h2>{t.capacity}</h2><p>{t.capacityNote}</p><div className="table-scroll"><table><thead><tr>{[t.room,t.slots,t.committed,t.requested,t.remaining,t.occupancy].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{rows.map(row=><tr key={row.service_point_id}><td>{row.name}</td><td>{row.estimated_slots ?? t.noSchedule}</td><td>{row.committed_services}</td><td>{row.requested_services}</td><td>{row.remaining_slots ?? '—'}</td><td>{row.occupancy_percent === null ? '—' : `${row.occupancy_percent}%`}</td></tr>)}</tbody></table>{!rows.length && <p>{vi.empty}</p>}</div></section>;
}

export function RequestCapacity({id}:{id:string}) {
  const [rows,setRows]=useState<CapacityRow[]>(); const [error,setError]=useState('');
  useEffect(()=>{const controller=new AbortController();setRows(undefined);setError('');api<CapacityRow[]>(`/management/company-packages/${id}/capacity`,{signal:controller.signal}).then(setRows).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:vi.error);});return()=>controller.abort();},[id]);
  return error?<ErrorPanel message={error}/>:rows?<CapacityTable rows={rows}/>:<Loading/>;
}

export function ManagementDashboard({revision}:{revision:number}) {
  const [query,setQuery]=useState(''); const [data,setData]=useState<BusinessSummary>(); const [error,setError]=useState('');
  useEffect(()=>{const controller=new AbortController();setData(undefined);setError('');api<BusinessSummary>(`/management/business-summary?${query}`,{signal:controller.signal}).then(setData).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:vi.error);});return()=>controller.abort();},[query,revision]);
  function filter(e:FormEvent<HTMLFormElement>){e.preventDefault();const form=new FormData(e.currentTarget);setQuery(new URLSearchParams({start_date:String(form.get('start_date')),end_date:String(form.get('end_date'))}).toString());}
  const maxValue=data?Math.max(1,...data.days.flatMap(day=>[day.individual_value,day.company_value])):1;
  return <div><div className="page-heading"><div><span className="eyebrow">{vi.brand}</span><h1>{t.title}</h1><p>{t.note}</p></div></div><form className="record-filters" onSubmit={filter}><label>{t.from}<input type="date" name="start_date" required defaultValue={data?.start_date}/></label><label>{t.to}<input type="date" name="end_date" required defaultValue={data?.end_date}/></label><button className="primary-button">{t.apply}</button></form>{error?<ErrorPanel message={error}/>:!data?<Loading/>:<><div className="business-kpis">{[[t.individual,amount(data.individual_value)],[t.company,amount(data.company_value)],[t.sold,data.individual_packages],[t.reserved,data.reserved_slots],[t.used,data.used_slots],[t.expired,data.expired_unused_slots],[t.utilization,`${data.utilization_percent}%`],[t.stay,data.avg_stay_minutes ?? '—']].map(([label,value])=><article className="panel" key={label}><span>{label}</span><strong>{value}</strong></article>)}</div>{data.missing_price_records>0&&<p role="status">{t.missing}: {data.missing_price_records}</p>}<section className="panel business-chart"><h2>{t.trend}</h2><div className="business-legend"><span>{t.individual}</span><span>{t.company}</span></div><div className="business-bars">{data.days.map(day=><div className="business-day" key={day.date}><time dateTime={day.date}>{day.date.slice(8)}/{day.date.slice(5,7)}</time><div><div className="business-bar individual" style={{width:`${day.individual_value/maxValue*100}%`}}/><span>{amount(day.individual_value)}</span><div className="business-bar company" style={{width:`${day.company_value/maxValue*100}%`}}/><span>{amount(day.company_value)}</span></div></div>)}</div></section><CapacityTable rows={data.capacity}/></>}</div>;
}

export function SystemWorkspace({onNavigate,isConnected}:{onNavigate:(page:string)=>void;isConnected:boolean}) {
 const [health,setHealth]=useState<SystemHealthResponse>();
 const [error,setError]=useState('');
 const [refresh,setRefresh]=useState(0);
 useEffect(()=>{const controller=new AbortController();setError('');api<SystemHealthResponse>('/admin/system-health',{signal:controller.signal}).then(setHealth).catch(err=>{if(!controller.signal.aborted)setError(err instanceof Error?err.message:vi.error);});return()=>controller.abort();},[refresh]);
 return <><div className="page-heading"><div><span className="eyebrow">{vi.brand}</span><h1>{t.systemTitle}</h1><p>{t.systemNote}</p></div></div>
 <section className="panel business-capacity"><div className="records-summary"><h2>{t.systemHealth}</h2><button className="secondary-button" onClick={()=>setRefresh(value=>value+1)}>{t.refresh}</button></div>{error?<ErrorPanel message={error} retry={()=>setRefresh(value=>value+1)}/>:!health?<Loading/>:<div className="business-kpis"><article><span>{t.database}</span><strong>{health.database==='HEALTHY'?t.healthy:t.unavailable}</strong></article><article><span>{t.aiService}</span><strong>{health.ai_service==='HEALTHY'?t.healthy:t.unavailable}</strong></article><article><span>{t.websocket}</span><strong>{isConnected?t.connected:t.disconnected}</strong></article><article><span>{t.adminConnections}</span><strong>{health.admin_websocket_connections}</strong></article><small>{t.checkedAt}: {formatFacilityDateTime(health.checked_at)}</small></div>}</section>
 <div className="business-kpis">{['patient-accounts','companies','logs','constraints'].map(key=><button key={key} className="panel system-shortcut" onClick={()=>onNavigate(key)}><strong>{resources[key].title}</strong><span>{resources[key].description}</span></button>)}<button className="panel system-shortcut" onClick={()=>onNavigate('settings')}><strong>{vi.settings}</strong></button></div></>;
}

export function ManagementOverview({revision,isConnected,navigate}:{revision:number;isConnected:boolean;navigate:(page:string,filter?:string,point?:string)=>void}) {
 const [operational,setOperational]=useState(false);
 return <><div className="period-switch enterprise-phases"><button aria-pressed={!operational} onClick={()=>setOperational(false)}>{t.title}</button><button aria-pressed={operational} onClick={()=>setOperational(true)}>{t.visitOverview}</button></div>{operational?<AdminDashboard revision={revision} isConnected={isConnected} navigate={navigate}/>:<><ManagementDashboard revision={revision}/></>}</>;
}
