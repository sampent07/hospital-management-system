import {fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {beforeEach,expect,it,vi as test} from 'vitest';
import {AdminLogin} from './AdminLogin';
import {AdminApp} from '../AdminApp';
import {AdminRecords} from './AdminRecords';
import {AdminNotifications} from '../components/AdminNotifications';
import {setAdminSession} from '../utils/adminApi';
import {companyAccountText as t,verificationText as verification,vi} from '../utils/adminResources';
import {fieldLabel} from '../utils/adminFormat';
const fetchMock=test.fn<typeof fetch>();
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
beforeEach(()=>{setAdminSession('');fetchMock.mockReset();test.stubGlobal('fetch',fetchMock);});

it('registers an enterprise account from the shared login without choosing a package',async()=>{
 fetchMock.mockImplementation(async()=>json({id:'challenge',status:'UNVERIFIED',demo_code:'123456',expires_at:'2026-12-14T10:00:00Z'}));
 render(<AdminLogin onLogin={test.fn()}/>);
 fireEvent.click(screen.getByRole('button',{name:t.open}));
 expect(screen.queryByLabelText(fieldLabel('package_id'))).not.toBeInTheDocument();
 for(const [key,value] of Object.entries({name:'Công ty mẫu',tax_code:'9900000001',contact_person:'Người mẫu',phone_number:'0900000001',email:'demo@example.com',username:'company.sample',password:'sample-password-for-test'})){
  const input=key==='username'||key==='password'?document.querySelector(`dialog input[name="${key}"]`)!:screen.getByLabelText(key==='name'?t.companyName:fieldLabel(key));
  fireEvent.change(input,{target:{value}});
 }
 fireEvent.click(screen.getByRole('button',{name:t.submit}));
 expect(await screen.findByText(verification.instruction)).toBeVisible();
 fireEvent.change(screen.getByLabelText(verification.code),{target:{value:'123456'}});
 fireEvent.click(screen.getByRole('button',{name:verification.verify}));
 expect(await screen.findByText(verification.success)).toBeVisible();
 expect(fetchMock.mock.calls[0][0]).toBe('/api/v1/company-account/register');
 const payload=JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
 expect(payload.username).toBe('company.sample');expect(payload.package_id).toBeUndefined();expect(payload.role).toBeUndefined();
});

it('routes an approved enterprise to its own information and requests',async()=>{
 fetchMock.mockImplementation(async url=>{
  const path=String(url);
  if(path.endsWith('/auth/login'))return json({role:'COMPANY',access_token:'sample',account_id:'a',username:'company',full_name:'Đại diện'});
  if(path.endsWith('/company-account/me'))return json({account:{username:'company',public_code:'DN1',status:'ACTIVE'},company:{name:'Công ty của tôi',tax_code:'9900000001',status:'ACTIVE'}});
  if(path.includes('/company-account/package-requests'))return json({items:[],total:0,page:1,page_size:12});
  if(path.includes('/company-online/packages'))return json({items:[{id:'p',name:'Gói mẫu',base_price:100000}],total:1});
  throw new Error('Unexpected API: '+path);
 });
 render(<AdminApp/>);
 fireEvent.change(screen.getByLabelText(vi.username),{target:{value:'company'}});fireEvent.change(screen.getByLabelText(vi.password),{target:{value:'sample-password'}});
 fireEvent.click(screen.getByRole('button',{name:vi.login}));
 expect(await screen.findByText('Công ty của tôi')).toBeVisible();
 expect(screen.queryByRole('navigation',{name:vi.mainNav})).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:t.requestPackage}));
 await screen.findByRole('option',{name:/Gói mẫu/});
 expect(screen.getByLabelText(fieldLabel('name'))).toHaveAttribute('readonly');
 expect(fetchMock.mock.calls.some(([url])=>String(url).includes('/admin/'))).toBe(false);
});

it('reviews enterprise account registration through its own endpoint with readable reviewer label',async()=>{
 fetchMock.mockResolvedValue(json({items:[{id:'r',name:'Công ty mẫu',status:'PENDING',reviewed_by_id_code:'AD1'}],total:1,page:1,page_size:12}));
 render(<AdminRecords resource="company-account-requests" accountId="admin"/>);
 fireEvent.click(await screen.findByRole('button',{name:`${vi.detail} Công ty mẫu`}));
 expect(screen.queryByText('reviewed_by_id_code')).not.toBeInTheDocument();
 expect(screen.getByText('Mã tài khoản người duyệt')).toBeVisible();
 fireEvent.change(screen.getByLabelText(vi.reviewReason),{target:{value:'Đã xác minh đại diện'}});
 fireEvent.click(screen.getByRole('button',{name:vi.approve}));
 await waitFor(()=>expect(fetchMock.mock.calls.some(([url,options])=>String(url).endsWith('/admin/company-account-requests/r')&&options?.method==='PUT')).toBe(true));
});

it('routes account registration notifications to account approval rather than package approval',async()=>{
 fetchMock.mockResolvedValue(json({items:[{id:'n',content:'Tài khoản doanh nghiệp chờ duyệt',notification_type:'COMPANY_ACCOUNT_REQUEST',is_read:true,created_at:'2026-12-01T01:00:00Z'}],total:1,unread_count:0,page_size:10}));
 const review=test.fn();const packages=test.fn();
 render(<AdminNotifications revision={0} onReview={test.fn()} onCompanyReview={packages} onCompanyAccountReview={review}/>);
 fireEvent.click(screen.getByRole('button',{name:'Thông báo'}));
 fireEvent.click(await screen.findByRole('button',{name:'Tài khoản doanh nghiệp chờ duyệt'}));
 expect(review).toHaveBeenCalledOnce();expect(packages).not.toHaveBeenCalled();
});


it('opens online account approvals from company management and defaults to pending requests', async () => {
 fetchMock.mockResolvedValue(json({items:[],total:0,page:1,page_size:12}));
 const navigate=test.fn();
 const view=render(<AdminRecords resource="companies" accountId="admin" onNavigate={navigate}/>);
 fireEvent.click(screen.getByRole('button',{name:'Hậu kiểm tài khoản doanh nghiệp'}));
 expect(navigate).toHaveBeenCalledWith('company-account-requests','');
 view.unmount();
 const approval=render(<AdminRecords resource="company-account-requests" accountId="admin" revision={0}/>);
 await waitFor(()=>expect(fetchMock.mock.calls.some(([url])=>String(url).includes('/admin/company-account-requests?')&&String(url).includes('status=PENDING'))).toBe(true));
 const count=fetchMock.mock.calls.length;
 approval.rerender(<AdminRecords resource="company-account-requests" accountId="admin" revision={1}/>);
 await waitFor(()=>expect(fetchMock.mock.calls.length).toBeGreaterThan(count));
});

it('accepts offline account requests in the shared approval page and filters by source',async()=>{
 fetchMock.mockImplementation(async (_url, options)=>json(options?.method==='POST'?{id:'challenge',status:'UNVERIFIED',demo_code:'123456',expires_at:'2026-12-14T10:00:00Z'}:{items:[],total:0,page:1,page_size:12}));
 render(<AdminRecords resource="company-account-requests" accountId="admin"/>);
 fireEvent.change(screen.getByLabelText('Nguồn đăng ký'),{target:{value:'OFFLINE'}});
 await waitFor(()=>expect(String(fetchMock.mock.lastCall?.[0])).toContain('source=OFFLINE'));
 fireEvent.click(screen.getByRole('button',{name:t.offline}));
 for(const [key,value] of Object.entries({name:'Công ty tại quầy',tax_code:'9900000088',contact_person:'Người mẫu',phone_number:'0900000001',email:'demo@example.com',username:'offline.sample',password:'sample-password-for-test'})){
  fireEvent.change(document.querySelector(`dialog input[name="${key}"]`)!,{target:{value}});
 }
 fireEvent.click(screen.getByRole('button',{name:t.submit}));
 expect(await screen.findByText(verification.instruction)).toBeVisible();
 fireEvent.change(screen.getByLabelText(verification.code),{target:{value:'123456'}});
 fireEvent.click(screen.getByRole('button',{name:verification.verify}));
 expect(await screen.findByText(verification.success)).toBeVisible();
 expect(fetchMock.mock.calls.some(([url,options])=>String(url).endsWith('/company-account/register-offline') && options?.method==='POST')).toBe(true);
});

it('manages the linked login from the company row without opening another page', async () => {
 fetchMock.mockImplementation(async (_url, options) => json(options?.method === 'PUT' ? {} : {items:[{id:'company-one',code:'COMPANY1',name:'Doanh nghiệp mẫu',tax_code:'9900000001',status:'ACTIVE',linked_accounts:[{id:'account-one',username:'dn.sample',public_code:'DN7',full_name:'Đại diện mẫu',role:'COMPANY',status:'ACTIVE'}]}],total:1}));
 render(<AdminRecords resource="companies" accountId="admin"/>);
 expect(await screen.findByText('DN7 · dn.sample')).toBeVisible();
 fireEvent.click(screen.getByRole('button',{name:'Quản lý tài khoản'}));
 const dialog = within(screen.getByRole('dialog'));
 fireEvent.change(await dialog.findByLabelText(/Trạng thái/),{target:{value:'DISABLED'}});
 fireEvent.change(screen.getByLabelText('Lý do vô hiệu hóa / xóa mềm'),{target:{value:'Yêu cầu tạm khóa của doanh nghiệp'}});
 fireEvent.click(screen.getByRole('button',{name:vi.save}));
 fireEvent.click(screen.getByRole('button',{name:vi.confirm}));
 await waitFor(()=>expect(fetchMock.mock.calls.some(([url,options])=>String(url).endsWith('/admin/accounts/account-one') && options?.method==='PUT')).toBe(true));
 expect(fetchMock.mock.calls.some(([url,options])=>String(url).endsWith('/admin/companies/account-one') && options?.method==='PUT')).toBe(false);
});

it('shows stable log and target codes instead of internal UUIDs', async () => {
 const id='bf36c580-76ee-4331-8397-f209e5de959e';
 const target='c4caf965-e0a5-4484-a589-4d27097a6c75';
 fetchMock.mockImplementation(async () => json({items:[{id,log_code:'NK001746',target_id:target,target_code:'AD1',target_record:'AD1 · Admin mẫu',actor_id:'admin',actor_id_label:'Admin mẫu',action_type:'LOGIN',details:{}}],total:1}));
 render(<AdminRecords resource="logs" accountId="admin"/>);
 fireEvent.click(await screen.findByRole('button',{name:`Chi tiết ${id}`}));
 const dialog=screen.getByRole('dialog');
 expect(dialog).toHaveTextContent('NK001746');
 expect(dialog).toHaveTextContent('Mã đối tượng bị tác động: AD1');
 expect(dialog).not.toHaveTextContent(id);
 expect(dialog).not.toHaveTextContent(target);
});

it('opens service points from a staffing shortage notification', async () => {
 fetchMock.mockImplementation(async () => json({items:[{id:'shortage',notification_type:'STAFFING_SHORTAGE',content:'Phòng Nội thiếu 1 bác sĩ. Yêu cầu bổ sung bác sĩ.',is_read:true}],total:1,unread_count:0,page:1,page_size:10}));
 const navigate=test.fn();const review=test.fn();
 render(<AdminNotifications revision={0} onReview={review} onStaffingReview={navigate}/>);
 fireEvent.click(screen.getByRole('button',{name:/Thông báo/}));
 fireEvent.click(await screen.findByRole('button',{name:'Phòng Nội thiếu 1 bác sĩ. Yêu cầu bổ sung bác sĩ.'}));
 expect(navigate).toHaveBeenCalledOnce();expect(review).not.toHaveBeenCalled();
});

it('reviews a package request inside enterprise management then filters the resulting lifecycle', async () => {
 let approved=false;
 fetchMock.mockImplementation(async (input,options)=>{
  const url=String(input);
  if(options?.method==='PUT'){approved=true;return json({status:'APPROVED'});}
  if(url.includes('/company-requests?'))return json({items:approved?[]:[{id:'req-life',name:'Doanh nghiệp mẫu',status:'PENDING'}],total:approved?0:1,page:1,page_size:12});
  if(url.includes('/registrations?'))return json({items:[],total:0,page:1,page_size:12});
  return json({items:[],total:0});
 });
 render(<AdminRecords resource="registrations" accountId="admin"/>);
 fireEvent.click(screen.getByRole('button',{name:'Chờ duyệt'}));
 fireEvent.click(await screen.findByRole('button',{name:'Duyệt / Từ chối'}));
 fireEvent.click(screen.getByRole('button',{name:vi.approve}));
 expect(fetchMock.mock.calls.some(([,options])=>options?.method==='PUT')).toBe(false);
 fireEvent.change(screen.getByLabelText(vi.reviewReason),{target:{value:'Đã xác nhận lịch khám với doanh nghiệp'}});
 fireEvent.click(screen.getByRole('button',{name:vi.approve}));
 await waitFor(()=>expect(approved).toBe(true));
 await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
 for(const [label,status] of [['Đã duyệt','APPROVED'],['Đang diễn ra','ONGOING'],['Hết hạn','EXPIRED'],['Từ chối','REJECTED'],['Ngừng hoạt động','DISABLED']]){
  fireEvent.click(screen.getByRole('button',{name:label}));
  await waitFor(()=>expect(fetchMock.mock.calls.some(([url])=>String(url).includes(`status=${status}`))).toBe(true));
 }
});
