import {useState,type FormEvent} from 'react';
import type {VerificationReceipt} from '../types/admin-api';
import {api} from '../utils/adminApi';
import {verificationText as t,vi,values} from '../utils/adminResources';
import {fieldLabel} from '../utils/adminFormat';
import {Modal,ErrorPanel} from './AdminUI';
import {VerificationForm} from './VerificationForm';

export function PatientRegistration({onClose}:{onClose:()=>void}){
 const [receipt,setReceipt]=useState<VerificationReceipt>();const [busy,setBusy]=useState(false);const [error,setError]=useState('');
 async function submit(event:FormEvent<HTMLFormElement>){event.preventDefault();if(busy)return;const data=new FormData(event.currentTarget);setBusy(true);setError('');try{setReceipt(await api<VerificationReceipt>('/auth/register-patient',{method:'POST',body:JSON.stringify(Object.fromEntries(data))}));}catch(e){setError(e instanceof Error?e.message:vi.error);}finally{setBusy(false);}}
 return <Modal title={t.patientRegister} onClose={onClose} busy={busy}>{receipt?<VerificationForm receipt={receipt} onDone={onClose}/>:<form onSubmit={submit}><div className="dialog-body"><div className="form-grid">{['username','password','full_name','phone_number','date_of_birth'].map(key=><label className="form-field" key={key}>{fieldLabel(key)}<input name={key} required type={key==='password'?'password':key==='date_of_birth'?'date':'text'} minLength={key==='password'?12:1} disabled={busy}/></label>)}<label className="form-field">{fieldLabel('gender')}<select name="gender">{['MALE','FEMALE','OTHER'].map(v=><option key={v} value={v}>{values[v]}</option>)}</select></label></div>{error&&<ErrorPanel message={error}/>}</div><div className="dialog-footer"><button className="primary-button" disabled={busy}>{busy?vi.saving:t.patientRegister}</button></div></form>}</Modal>;
}
