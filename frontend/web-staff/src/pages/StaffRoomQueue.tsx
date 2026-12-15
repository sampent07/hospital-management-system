import {useCallback,useEffect,useState} from 'react';
import {api} from '../utils/adminApi';
import {staffRoomText as t,vi} from '../utils/adminResources';
import {ErrorPanel,Loading} from '../components/AdminUI';
import {useWebSocket} from '../hooks/useWebSocket';

type Patient={progress_id:string;patient_name:string;visit_code:string;queue_number:number;version:number;patient_arrived_at:string|null;patient_reported_done_at:string|null};
type Queue={service_point_name:string;waiting_patients:Patient[];in_progress_patients:Patient[]};

export function StaffRoomQueue({pointId}:{pointId:string}){
 const [queue,setQueue]=useState<Queue>();const [error,setError]=useState('');const [busy,setBusy]=useState('');
 const refresh=useCallback(async()=>{try{setQueue(await api<Queue>(`/queues/service-points/${pointId}`));setError('');}catch(e){setError(e instanceof Error?e.message:vi.error);}},[pointId]);
 useEffect(()=>{void refresh();const onFocus=()=>void refresh();window.addEventListener('focus',onFocus);return()=>window.removeEventListener('focus',onFocus);},[refresh]);
 useWebSocket(event=>{if(event.event_type.startsWith('visit_progress.'))void refresh();},undefined,()=>void refresh());
 async function change(row:Patient,status:'IN_PROGRESS'|'COMPLETED'){if(busy)return;setBusy(row.progress_id);setError('');try{await api(`/visits/progress/${row.progress_id}/status`,{method:'PUT',body:JSON.stringify({new_status:status,expected_version:row.version})});await refresh();}catch(e){setError(e instanceof Error?e.message:vi.error);}finally{setBusy('');}}
 return <section className="panel"><h2>{queue?.service_point_name||t.title}</h2>{error&&<ErrorPanel message={error} retry={()=>void refresh()}/>} {!queue?<Loading/>:<div className="staff-room-grid"><section><h3>{t.waiting} ({queue.waiting_patients.length})</h3>{!queue.waiting_patients.length&&<p>{t.empty}</p>}{queue.waiting_patients.map(row=><article className="patient-progress-row" key={row.progress_id}><div><strong>{row.patient_name}</strong><p>{row.visit_code} · {t.number} {row.queue_number}</p>{row.patient_arrived_at&&<span className="status-badge warning">{t.arrived}</span>}{row.patient_reported_done_at&&<span className="status-badge info">{t.reported}</span>}</div><button className="secondary-button" disabled={!!busy} onClick={()=>void change(row,'IN_PROGRESS')}>{t.start}</button></article>)}</section><section><h3>{t.inProgress} ({queue.in_progress_patients.length})</h3>{!queue.in_progress_patients.length&&<p>{t.empty}</p>}{queue.in_progress_patients.map(row=><article className="patient-progress-row" key={row.progress_id}><div><strong>{row.patient_name}</strong><p>{row.visit_code} · {t.number} {row.queue_number}</p>{row.patient_reported_done_at&&<span className="status-badge info">{t.reported}</span>}</div><button className="primary-button" disabled={!!busy} onClick={()=>void change(row,'COMPLETED')}>{t.complete}</button></article>)}</section></div>}</section>;
}
