import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {beforeEach,expect,it,vi as test} from 'vitest';
import {PatientVisits} from './PatientVisits';
import {patientSignalText as t} from '../utils/adminResources';
import {setAdminSession} from '../utils/adminApi';

const fetchMock=test.fn<typeof fetch>();
const json=(value:unknown)=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});
beforeEach(()=>{fetchMock.mockReset();test.stubGlobal('fetch',fetchMock);setAdminSession('patient-token');});

it('requires the room proof and a sustained hold before sending an arrival signal',async()=>{
 fetchMock.mockImplementation(async(_url,options)=>options?.method==='POST'?json({signal:'ARRIVED'}):json({items:[{id:'visit',display_code:'LK000001',status:'IN_PROGRESS',check_in_at:'2026-12-14T02:00:00Z',progress_items:[{id:'progress',service_name:'Khám Nội',service_point_name:'Phòng Nội',status:'WAITING',patient_arrived_at:null,patient_reported_done_at:null,completed_at:null}]}],total:1,page:1,page_size:10}));
 render(<PatientVisits/>);
 fireEvent.click(await screen.findByRole('button',{name:t.confirmArrival}));
 expect(screen.getByText(t.arrivalWarning)).toBeVisible();
 const hold=screen.getByRole('button',{name:t.holdButton});
 expect(hold).toBeDisabled();
 fireEvent.change(screen.getByLabelText(t.proof),{target:{value:'1234'}});
 fireEvent.pointerDown(hold);fireEvent.pointerUp(hold);
 await new Promise(resolve=>setTimeout(resolve,100));
 expect(fetchMock.mock.calls.some(([,options])=>options?.method==='POST')).toBe(false);
 fireEvent.pointerDown(hold);
 await waitFor(()=>expect(fetchMock.mock.calls.some(([url,options])=>String(url).includes('/confirm-arrival')&&options?.method==='POST')).toBe(true),{timeout:2500});
});
