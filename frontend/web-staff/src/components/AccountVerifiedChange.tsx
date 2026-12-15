import {useState,type FormEvent} from 'react';
import type {VerificationReceipt} from '../types/admin-api';
import {api} from '../utils/adminApi';
import {accountChangeText as t,vi} from '../utils/adminResources';
import {Modal,ErrorPanel} from './AdminUI';
import {VerificationForm} from './VerificationForm';

export function AccountVerifiedChange({onVerified}:{onVerified:()=>void}){
 const [open,setOpen]=useState(false);const [receipt,setReceipt]=useState<VerificationReceipt>();const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [purpose,setPurpose]=useState('PASSWORD');
 async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();if(busy)return;setBusy(true);setError('');const data=Object.fromEntries(new FormData(e.currentTarget));try{setReceipt(await api<VerificationReceipt>('/auth/changes',{method:'POST',body:JSON.stringify(data)}));}catch(err){setError(err instanceof Error?err.message:vi.error);}finally{setBusy(false);}}
 return <><button className="secondary-button" onClick={()=>{setOpen(true);setReceipt(undefined);setError('');}}>{t.title}</button>{open&&<Modal title={t.title} onClose={()=>setOpen(false)} busy={busy}>{receipt?<VerificationForm change receipt={receipt} onDone={()=>{setOpen(false);onVerified();}}/>:<form onSubmit={submit}><div className="dialog-body"><label className="form-field">{t.action}<select name="purpose" value={purpose} onChange={e=>setPurpose(e.target.value)}>{Object.entries(t.actions).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><label className="form-field">{t.currentPassword}<input type="password" name="current_password" required autoComplete="current-password"/></label><label className="form-field">{t.newValue}<input name="value" type={purpose==='PASSWORD'?'password':'text'} required/></label>{purpose==='LINK_PATIENT'&&<label className="form-field">{t.identity}<input name="identity" required/></label>}{error&&<ErrorPanel message={error}/>}</div><div className="dialog-footer"><button className="primary-button" disabled={busy}>{busy?vi.saving:t.send}</button></div></form>}</Modal>}</>;
}
