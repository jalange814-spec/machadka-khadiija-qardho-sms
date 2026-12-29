import React from 'react';
import {
  Users,
  CalendarCheck,
  Award,
  Wallet,
  CalendarDays,
  Megaphone,
  Presentation,
  BookOpen,
  FilePen,
  Trophy,
  BarChart3,
  Clock,
  type LucideIcon,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { getVisibleNavigationGroups } from '../../config/navigation';

/**
 * Telefoonka: shabakad astaamo midab leh oo qaybaha app-ka si toos ah u furaysa.
 * Waxaa la muujiyaa oo keliya qaybaha doorka isticmaaluhu geli karo (isla xeerka menu-ga bidix).
 */
interface Tile {
  key: string;
  label: string;
  icon: LucideIcon;
  /** midabka: bilow → dhammaad */
  tone: [string, string];
}

const STAFF_TILES: Tile[] = [
  { key: 'students_list', label: 'Ardayda', icon: Users, tone: ['#3B82F6', '#1D4ED8'] },
  { key: 'attendance_students', label: 'Xaadirin', icon: CalendarCheck, tone: ['#22C55E', '#15803D'] },
  { key: 'exams_marks_entry', label: 'Buundooyin', icon: FilePen, tone: ['#A855F7', '#7E22CE'] },
  { key: 'exams_reports', label: 'Natiijooyin', icon: Award, tone: ['#FB923C', '#EA580C'] },
  { key: 'fees_payments', label: 'Lacagaha', icon: Wallet, tone: ['#14B8A6', '#0F766E'] },
  { key: 'timetable_main', label: 'Jadwalka', icon: CalendarDays, tone: ['#38BDF8', '#0369A1'] },
  { key: 'classes_list', label: 'Fasallada', icon: BookOpen, tone: ['#818CF8', '#4338CA'] },
  { key: 'teachers_list', label: 'Macallimiin', icon: Presentation, tone: ['#F472B6', '#BE185D'] },
  { key: 'messaging_notices', label: 'Ogeysiisyo', icon: Megaphone, tone: ['#FBBF24', '#D97706'] },
  { key: 'exams_top10', label: 'Top 10', icon: Trophy, tone: ['#F59E0B', '#B45309'] },
  { key: 'exams_history', label: 'Natiijo hore', icon: Clock, tone: ['#64748B', '#334155'] },
  { key: 'reports_students', label: 'Warbixin', icon: BarChart3, tone: ['#F87171', '#B91C1C'] },
];

const PORTAL_TILES: Tile[] = [
  { key: 'portal_exams', label: 'Natiijooyin', icon: Award, tone: ['#FB923C', '#EA580C'] },
  { key: 'portal_attendance', label: 'Xaadirin', icon: CalendarCheck, tone: ['#22C55E', '#15803D'] },
  { key: 'portal_timetable', label: 'Jadwalka', icon: CalendarDays, tone: ['#38BDF8', '#0369A1'] },
  { key: 'portal_fees', label: 'Lacagaha', icon: Wallet, tone: ['#14B8A6', '#0F766E'] },
  { key: 'portal_announcements', label: 'Ogeysiisyo', icon: Megaphone, tone: ['#FBBF24', '#D97706'] },
  { key: 'portal_top10', label: 'Top 10', icon: Trophy, tone: ['#A855F7', '#7E22CE'] },
];

export const AppGrid: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { currentRole, currentUser, rbacPolicies, navigateToSubmenu } = useApp();
  const children = new Map(
    getVisibleNavigationGroups(currentRole, currentUser?.permissions, rbacPolicies).flatMap((g) => g.children.map((c) => [c.key, c] as const))
  );
  const isPortal = currentRole === 'Student' || currentRole === 'Parent';
  const tiles = (isPortal ? PORTAL_TILES : STAFF_TILES).filter((t) => children.has(t.key));
  if (tiles.length < 3) return null;

  return (
    <section
      aria-label="Qaybaha"
      className={`md:hidden rounded-[24px] bg-white dark:bg-slate-900 border border-[#E6EEEC] dark:border-slate-800 p-4 shadow-[0_10px_30px_-18px_rgba(0,64,56,0.45)] ${className}`}
    >
      <h3 className="text-[14px] font-extrabold text-[#0F2A27] dark:text-slate-100 mb-3">Qaybaha</h3>
      <div className="grid grid-cols-3 gap-2.5">
        {tiles.map((t) => {
          const Icon = t.icon;
          const c = children.get(t.key)!;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => navigateToSubmenu(c.module, c.tab, undefined, c.key)}
              className="flex flex-col items-center justify-center gap-2 rounded-[18px] border border-[#EDF2F1] dark:border-slate-800 bg-[#FBFDFD] dark:bg-slate-800/50 px-1 pt-3.5 pb-3 active:scale-95 transition-transform"
            >
              <span
                className="relative w-[50px] h-[50px] rounded-[16px] flex items-center justify-center text-white overflow-hidden"
                style={{ background: `linear-gradient(145deg, ${t.tone[0]}, ${t.tone[1]})`, boxShadow: `0 10px 18px -8px ${t.tone[1]}` }}
              >
                <span className="absolute inset-x-0 top-0 h-1/2 bg-white/20 rounded-b-[60%]" aria-hidden="true" />
                <Icon className="relative w-6 h-6" strokeWidth={2.2} />
              </span>
              <span className="text-[11.5px] font-bold text-slate-700 dark:text-slate-200 leading-tight text-center">{t.label}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
};
