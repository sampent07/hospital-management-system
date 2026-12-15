import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ManagementDashboard, SystemWorkspace } from './ManagementDashboard';
import { setAdminSession, canOpenPage } from '../utils/adminApi';
import { managementText as t } from '../utils/adminResources';

afterEach(()=>{cleanup();vi.unstubAllGlobals();setAdminSession('',undefined,'SYSTEM_ADMIN');});
it('separates technical and business navigation',()=>{
 setAdminSession('',undefined,'HOSPITAL_MANAGER');expect(canOpenPage('settings')).toBe(false);expect(canOpenPage('accounts')).toBe(false);expect(canOpenPage('registrations')).toBe(true);
 setAdminSession('',undefined,'SYSTEM_ADMIN');expect(canOpenPage('registrations')).toBe(false);expect(canOpenPage('logs')).toBe(true);
 const navigate=vi.fn();render(<SystemWorkspace onNavigate={navigate}/>);fireEvent.click(screen.getByRole('button',{name:/Nhật ký hệ thống/}));expect(navigate).toHaveBeenCalledWith('logs');
});
it('renders zero values and missing schedule without inventing capacity',async()=>{
 vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify({start_date:'2026-12-01',end_date:'2026-12-01',individual_value:0,company_value:0,individual_packages:0,reserved_slots:0,used_slots:0,expired_unused_slots:0,utilization_percent:0,missing_price_records:2,avg_stay_minutes:null,days:[{date:'2026-12-01',individual_value:0,company_value:0}],capacity:[{service_point_id:'room',name:'Phòng mẫu',estimated_slots:null,committed_services:0,requested_services:0,remaining_slots:null,occupancy_percent:null}]}),{status:200})));
 render(<ManagementDashboard revision={0}/>);expect(await screen.findByText(t.noSchedule)).toBeInTheDocument();expect(screen.getByText(t.missing+': 2')).toBeInTheDocument();expect(document.body.textContent).not.toMatch(/NaN|Infinity/);
});
