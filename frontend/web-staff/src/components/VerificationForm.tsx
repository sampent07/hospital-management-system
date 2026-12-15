import {useState, type FormEvent} from 'react';
import type {VerificationReceipt} from '../types/admin-api';
import {api} from '../utils/adminApi';
import {verificationText as t, vi} from '../utils/adminResources';
import {ErrorPanel} from './AdminUI';

export function VerificationForm({receipt,onDone,change=false}:{receipt:VerificationReceipt;onDone:()=>void;change?:boolean}) {
 const [busy,setBusy]=useState(false); const [error,setError]=useState(''); const [done,setDone]=useState(false);
 async function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();if(busy)return; const data=new FormData(event.currentTarget);setBusy(true);setError('');try{await api(change?'/auth/changes/verify':'/auth/verify',{method:'POST',body:JSON.stringify({challenge_id:receipt.id,code:String(data.get('code'))})});setDone(true);}catch(err){setError(err instanceof Error?err.message:vi.error);}finally{setBusy(false);}}
 if(done)return <div className="dialog-body"><p role="status">{t.success}</p><button className="primary-button" onClick={onDone}>{vi.close}</button></div>;
 return <form onSubmit={submit}><div className="dialog-body"><p>{t.instruction}</p>{receipt.demo_code&&<p className="form-hint">{t.demo}: <strong>{receipt.demo_code}</strong></p>}<label className="form-field">{t.code}<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required disabled={busy}/></label>{error&&<ErrorPanel message={error}/>}</div><div className="dialog-footer"><button className="primary-button" disabled={busy}>{busy?vi.saving:t.verify}</button></div></form>;
}
