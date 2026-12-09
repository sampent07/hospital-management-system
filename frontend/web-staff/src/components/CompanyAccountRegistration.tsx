import { useRef, useState, type FormEvent } from 'react';
import type { CompanyAccountWrite, CompanyOnlineReceipt } from '../types/admin-api';
import { api, ApiError } from '../utils/adminApi';
import { companyAccountText as t, companyOnlineText, vi } from '../utils/adminResources';
import { fieldLabel } from '../utils/adminFormat';
import { ErrorPanel, Modal } from './AdminUI';

export function CompanyAccountRegistration({onClose, offline = false}: {onClose:()=>void; offline?: boolean}) {
  const [busy,setBusy] = useState(false); const sending=useRef(false);
  const [error,setError]=useState(''); const [fields,setFields]=useState<Record<string,string>>({});
  const [receipt,setReceipt]=useState<CompanyOnlineReceipt>();
  const label=(key:string)=>key==='name'?t.companyName:fieldLabel(key);
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault(); if(sending.current) return;
    const data=new FormData(event.currentTarget); const value=(key:string)=>String(data.get(key)||'').trim();
    const payload:CompanyAccountWrite={username:value('username'),password:String(data.get('password')||''),name:value('name'),tax_code:value('tax_code'),contact_person:value('contact_person'),phone_number:value('phone_number'),email:value('email'),address:value('address')||null};
    sending.current=true;setBusy(true);setError('');setFields({});
    try {setReceipt(await api<CompanyOnlineReceipt>(offline ? '/company-account/register-offline' : '/company-account/register',{method:'POST',body:JSON.stringify(payload)}));}
    catch(err){setError(err instanceof Error?err.message:vi.error);if(err instanceof ApiError)setFields(err.fields);}
    finally{sending.current=false;setBusy(false);}
  }
  return <Modal title={offline ? t.offline : t.title} context={t.open} onClose={onClose} busy={busy}>{receipt?<><div className="dialog-body"><p role="status">{t.success}</p><p>{companyOnlineText.receipt}: {receipt.id}</p></div><div className="dialog-footer"><button className="primary-button" onClick={onClose}>{vi.close}</button></div></>:<form onSubmit={submit}><div className="dialog-body"><p>{t.intro}</p><div className="form-grid">{['name','tax_code','contact_person','phone_number','email','address','username','password'].map(key=><label key={key} className="form-field">{label(key)}<input aria-label={label(key)} name={key} required={key!=='address'} disabled={busy} type={key==='password'?'password':key==='email'?'email':'text'} minLength={key==='password'?12:undefined} maxLength={key==='password'?72:key==='name'?200:key==='address'?2000:key==='username'?50:100} autoComplete={key==='password'?'new-password':undefined} aria-invalid={Boolean(fields[key])}/>{fields[key]&&<small role="alert">{fields[key]}</small>}</label>)}</div><p className="form-hint">{t.passwordHint}</p>{error&&<ErrorPanel message={error}/>}</div><div className="dialog-footer"><button type="button" disabled={busy} className="secondary-button" onClick={onClose}>{companyOnlineText.back}</button><button className="primary-button" disabled={busy}>{busy?vi.saving:t.submit}</button></div></form>}</Modal>;
}
