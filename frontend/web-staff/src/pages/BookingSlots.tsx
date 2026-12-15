import {useEffect,useState,type FormEvent} from 'react';
import type {RecordPage} from '../types/admin-api';
import {api} from '../utils/adminApi';
import {slotText as t,vi} from '../utils/adminResources';
import {displayValue} from '../utils/adminFormat';
import {ErrorPanel,Loading} from '../components/AdminUI';

export function BookingSlots(){
 const [data,setData]=useState<RecordPage>();const [error,setError]=useState('');const [busy,setBusy]=useState(false);const [page,setPage]=useState(1);const [revision,setRevision]=useState(0);
 useEffect(()=>{const c=new AbortController();api<RecordPage>(`/management/booking-slots?page=${page}`,{signal:c.signal}).then(setData).catch(e=>{if(!c.signal.aborted)setError(e instanceof Error?e.message:vi.error);});return()=>c.abort();},[page,revision]);
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();if(busy)return;const d=new FormData(e.currentTarget);setBusy(true);setError('');try{await api('/management/booking-slots',{method:'POST',body:JSON.stringify({starts_at:new Date(String(d.get('starts_at'))).toISOString(),ends_at:new Date(String(d.get('ends_at'))).toISOString(),capacity:Number(d.get('capacity'))})});setRevision(v=>v+1);}catch(err){setError(err instanceof Error?err.message:vi.error);}finally{setBusy(false);}}
 return <section className="panel"><h2>{t.title}</h2>{error&&<ErrorPanel message={error}/>}<form onSubmit={submit}><div className="form-grid">{(['starts_at','ends_at','capacity'] as const).map(key=><label key={key} className="form-field">{t[key]}<input name={key} type={key==='capacity'?'number':'datetime-local'} min={key==='capacity'?1:undefined} required disabled={busy}/></label>)}</div><button className="primary-button" disabled={busy}>{t.create}</button></form>{!data?<Loading/>:data.items.map(row=><p key={String(row.id)}>{displayValue('starts_at',row.starts_at)} – {displayValue('ends_at',row.ends_at)} · {t.booked}: {String(row.booked_count)}/{String(row.capacity)}</p>)}<div className="pagination"><button disabled={page===1} onClick={()=>setPage(v=>v-1)}>{vi.previous}</button><span>{vi.page} {page}</span><button disabled={!data||page*20>=data.total} onClick={()=>setPage(v=>v+1)}>{vi.next}</button></div></section>;
}
