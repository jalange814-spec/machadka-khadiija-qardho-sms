/**
 * Menu-ga hoose ee telefoonka (sida app-yada Play Store): 4 qaybood oo ugu muhiimsan + "Kale"
 * oo furaya menu-ga buuxa. Kaliya telefoonka ayuu u muuqdaa (md:hidden); kombuyuutarku sidiisa ayuu yahay.
 */
import React from 'react';
import { Home, Users, CalendarCheck, Wallet, Award, CalendarDays, LayoutGrid, type LucideIcon } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { canAccessModule } from '../../utils/rbac';

type Tab = { key: string; label: string; icon: LucideIcon; module: string; tab: string };

export const BottomTabBar: React.FC = () => {
  const { currentUser, currentRole, activeModule, activeChildKey, navigateToSubmenu, setIsMobileSidebarOpen, rbacPolicies } =
    useApp() as any;
  if (!currentUser) return null;

  const can = (m: string) => canAccessModule(currentRole, m as any, currentUser.permissions, rbacPolicies);

  let tabs: Tab[];
  if (currentRole === 'Student' || currentRole === 'Parent') {
    tabs = [
      { key: 'portal_overview', label: 'Home', icon: Home, module: 'student_portal', tab: 'overview' },
      { key: 'portal_exams', label: 'Natiijo', icon: Award, module: 'student_portal', tab: 'exams' },
      { key: 'portal_attendance', label: 'Xaadirin', icon: CalendarCheck, module: 'student_portal', tab: 'attendance' },
      { key: 'portal_fees', label: 'Lacag', icon: Wallet, module: 'student_portal', tab: 'fees' },
    ];
  } else if (currentRole === 'Teacher') {
    tabs = [
      { key: 'dashboard_overview', label: 'Home', icon: Home, module: 'dashboard', tab: 'overview' },
      { key: 'attendance_students', label: 'Xaadirin', icon: CalendarCheck, module: 'attendance', tab: 'students' },
      { key: 'exams_marks_entry', label: 'Natiijo', icon: Award, module: 'exams', tab: 'marks_entry' },
      { key: 'dashboard_my_timetable', label: 'Jadwal', icon: CalendarDays, module: 'dashboard', tab: 'my_timetable' },
    ];
  } else {
    const all: Tab[] = [
      { key: 'dashboard_overview', label: 'Home', icon: Home, module: 'dashboard', tab: 'overview' },
      { key: 'students_list', label: 'Ardayda', icon: Users, module: 'students', tab: 'list' },
      { key: 'attendance_students', label: 'Xaadirin', icon: CalendarCheck, module: 'attendance', tab: 'students' },
      { key: 'fees_payments', label: 'Lacag', icon: Wallet, module: 'fees', tab: 'payments' },
      { key: 'exams_reports', label: 'Natiijo', icon: Award, module: 'exams', tab: 'report_cards' },
    ];
    tabs = all.filter((t) => can(t.module)).slice(0, 4);
  }

  const isActive = (t: Tab) =>
    activeChildKey ? activeChildKey === t.key : activeModule === t.module && t.key.endsWith('overview');

  return (
    <nav
      aria-label="Menu-ga hoose"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 px-3 pb-[max(10px,env(safe-area-inset-bottom))] pt-2 pointer-events-none"
    >
      <div className="pointer-events-auto mx-auto max-w-md rounded-[22px] bg-[#00463F] shadow-[0_12px_30px_-8px_rgba(0,40,35,0.55)] flex items-stretch px-1.5 py-1.5">
        {tabs.map((t) => {
          const active = isActive(t);
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => navigateToSubmenu(t.module, t.tab, undefined, t.key)}
              aria-current={active ? 'page' : undefined}
              className={`flex-1 flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 transition-colors active:scale-95 ${
                active ? 'bg-white/12 text-[#FCA700]' : 'text-[#A7D7D1]'
              }`}
            >
              <Icon className="w-[22px] h-[22px]" strokeWidth={active ? 2.4 : 2} />
              <span className={`text-[10.5px] leading-none ${active ? 'font-extrabold' : 'font-semibold'}`}>{t.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setIsMobileSidebarOpen(true)}
          className="flex-1 flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 text-[#A7D7D1] active:scale-95"
        >
          <LayoutGrid className="w-[22px] h-[22px]" />
          <span className="text-[10.5px] leading-none font-semibold">Kale</span>
        </button>
      </div>
    </nav>
  );
};
