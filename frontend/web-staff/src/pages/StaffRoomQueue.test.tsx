import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import {beforeEach,expect,it,vi as test} from 'vitest';
import {StaffRoomQueue} from './StaffRoomQueue';
import {staffRoomText as t} from '../utils/adminResources';
import {setAdminSession} from '../utils/adminApi';

const fetchMock=test.fn<typeof fetch>();
const json=(value:unknown)=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});
test.mock('../hooks/useWebSocket',()=>({useWebSocket:()=>({isConnected:false})}));
beforeEach(()=>{fetchMock.mockReset();test.stubGlobal('fetch',fetchMock);setAdminSession('staff-token');});

it('shows patient signals and lets staff confirm clinical completion',async()=>{
 fetchMock.mockImplementation(async(_url,options)=>options?.method==='PUT'?json({status:'COMPLETED'}):json({service_point_name:'Phòng Nội',waiting_patients:[],in_progress_patients:[{progress_id:'progress',patient_name:'Bệnh nhân mẫu',visit_code:'LK000001',queue_number:1,version:2,patient_arrived_at:'2026-12-14T01:00:00Z',patient_reported_done_at:'2026-12-14T01:10:00Z'}]}));
 render(<StaffRoomQueue pointId="room"/>);
 expect(await screen.findByText(t.reported)).toBeVisible();
 fireEvent.click(screen.getByRole('button',{name:t.complete}));
 await waitFor(()=>expect(fetchMock.mock.calls.some(([url,options])=>String(url).endsWith('/visits/progress/progress/status')&&options?.method==='PUT'&&JSON.parse(String(options.body)).new_status==='COMPLETED')).toBe(true));
});
