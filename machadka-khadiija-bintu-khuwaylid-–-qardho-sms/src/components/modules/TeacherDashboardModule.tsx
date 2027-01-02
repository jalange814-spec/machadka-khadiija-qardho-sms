/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

// The teacher's own dashboard: greeting with a daily responsibility reminder,
// today's own timetable, two big actions (attendance and results) and today's
// attendance summary. Teachers have no other modules.
import { schoolBrand } from '../../utils/schoolBrand';
import React, { useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { time12 } from '../../utils/lessonTime';
import {
  CalendarCheck,
  Award,
  ArrowRight,
  CheckCircle2,
  UserCheck,
  UserX,
  AlertTriangle,
  Sun,
  Sunset,
  Moon,
  CalendarDays,
  Clock,
  MapPin,
  BookOpen,
  Sparkles,
  Circle,
} from 'lucide-react';
import { CountUp, GREETING, dayPartOf, hijriLabel, useNow, type DayPart } from '../common/PortalGreeting';

const isoOf = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** getDay(): 0 = Axad … 6 = Sabti */
const SO_DAYS = ['Axad', 'Isniin', 'Talaado', 'Arbaco', 'Khamiis', 'Jimce', 'Sabti'] as const;

/** Erayo dhiirigelin ah oo ku habboon macallinka shareecada: subax / galab / habeen, maalin walba mid kale. */
const RESPONSIBILITY: Record<DayPart, string[]> = {
  subax: [
    'Niyadda ku hagaaji: casharka shareecada ee aad maanta dhigayso waa cibaado iyo sadaqo socota.',
    'Adigu waxaad ku jirtaa shaqadii nebiyada: baridda cilmiga diinta. Subax barakaysan!',
    'Arday kasta oo aad maanta bartid aayad ama xukun, ajarkiisa ayaad la wadaagi doontaa, insha Allaah.',
    'Casharka ku bilow Bismillaah iyo duco; Ilaahay ayaa furaya qalbiyada ardayda.',
    'Macallinka shareecadu waa tusaale. Akhlaaqdaada ayaa ah casharka ugu horreeya ee ardaydu arkaan.',
  ],
  galab: [
    'Dulqaad u yeelo ardayga daahay; macallinka sabarka leh Ilaahay ayaa abaal-mariya.',
    'Xaadiriska iyo buundooyinka si daacad ah u geli; daacadnimadu waa qayb ka mid ah diinta aad dhigayso.',
    'Cilmiga aad bixiso ma yaraado ee wuu kordhaa. Sii wad dadaalka, Macallin!',
    'Su’aalaha ardayda naxariis ugu soo dhawee; sidaas ayay cilmiga diinta ku jeclaadaan.',
    'Hal arday oo aad u horseeddo Qur’aanka iyo akhlaaq wanaagsan waa guul weyn oo waarta.',
  ],
  habeen: [
    'Ilaahay uga mahadnaq inuu kaa dhigay qof cilmiga diinta baraya.',
    'Ardaydaada ugu duceey habeenkan; ducada macallinku waa hadiyad aan muuqan.',
    'Casharka berri dib u eeg oo isu diyaari; diyaargarowgu waa amaano.',
    'Si fiican u naso: jidhkaaguna xaq ayuu kugu leeyahay, berrina cashar kale ayaa ku sugaya.',
  ],
};

/** Dugsiyada caadiga ah (maadooyin kala duwan): erayo guud oo macallin kasta ku habboon. */
const RESPONSIBILITY_GENERAL: Record<DayPart, string[]> = {
  subax: [
    'Subax wanaagsan! Casharka aad maanta dhigayso wuxuu dhisayaa mustaqbalka arday.',
    'Casharka si cad u bilow: sheeg waxa ay ardaydu maanta baran doonaan.',
    'Macallinku waa tusaale. Dhaqankaaga ayaa ah casharka ugu horreeya ee ardaydu arkaan.',
    'Arday kasta magaciisa ku salaan; qofka la xushmeeyo wax buu bartaa.',
  ],
  galab: [
    'Dulqaad u yeelo ardayga daahay; mararka qaar hal sharaxaad oo dheeraad ah ayaa ku filan.',
    'Xaadiriska iyo buundooyinka si daacad ah oo waqtigooda ah u geli.',
    'Su’aalaha ardayda naxariis ugu soo dhawee; su’aashu waa bilowga fahamka.',
    'Cilmiga aad bixiso ma yaraado ee wuu kordhaa. Sii wad dadaalka, Macallin!',
  ],
  habeen: [
    'Maanta shaqo fiican baad qabatay. Mahadsanid, Macallin!',
    'Casharka berri dib u eeg oo isu diyaari; diyaargarowgu waa kala badh guusha.',
    'Si fiican u naso, berrina cashar kale ayaa ku sugaya.',
  ],
};

const WEEK_DEFAULT = ['Sabti', 'Axad', 'Isniin', 'Talaado', 'Arbaco', 'Khamiis'] as const;

const toMin = (hhmm: string) => {
  const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};

export const TeacherDashboardModule: React.FC = () => {
  const {
    currentUser,
    settings,
    classes,
    students,
    attendance,
    exams,
    subjects,
    teachers,
    timetable,
    timetableConfig,
    activeChildKey,
    navigateToSubmenu,
  } = useApp();

  const now = useNow(30_000);
  const today = isoOf(now);
  const clockPart = dayPartOf(now);

  const me = useMemo(
    () =>
      teachers.find((t) => t.id === currentUser?.linkedTeacherId) ||
      teachers.find((t) => t.fullName === currentUser?.fullName),
    [teachers, currentUser]
  );

  const { classCount, takenCount, present, absent } = useMemo(() => {
    const withStudents = new Set(students.filter((s) => s.status === 'Active').map((s) => s.classId));
    const ids = classes.filter((c) => withStudents.has(c.id)).map((c) => c.id);
    const todays = attendance.filter((a) => a.date === today && withStudents.has(a.classId));
    const takenIds = new Set(todays.map((a) => a.classId));
    return {
      classCount: ids.length,
      takenCount: ids.filter((id) => takenIds.has(id)).length,
      present: todays.filter((a) => a.status === 'Present' || a.status === 'Late').length,
      absent: todays.filter((a) => a.status === 'Absent').length,
    };
  }, [classes, students, attendance, today]);

  // Jadwalka macallinka ee maanta
  const dayName = SO_DAYS[now.getDay()];
  const mySlots = useMemo(() => {
    const tid = me?.id || currentUser?.linkedTeacherId;
    return timetable
      .filter((t) => !tid || t.teacherId === tid || (!!me && t.teacherName === me.fullName))
      .sort((a, b) => a.period - b.period);
  }, [timetable, me, currentUser]);
  const todaySlots = useMemo(() => mySlots.filter((t) => t.day === dayName), [mySlots, dayName]);
  const weekDays: string[] = timetableConfig?.days?.length ? timetableConfig.days : [...WEEK_DEFAULT];
  const showWeek = activeChildKey === 'dashboard_my_timetable';
  const classById = useMemo(() => new Map(classes.map((c) => [c.id, c])), [classes]);

  // Waqtiga shaqada macallinka (Subax / Galab / Habeen): marka hore xogta macallinka
  // ("Waqtiga: Subax"), haddii kale fasallada jadwalkiisa.
  const myShifts = useMemo(() => {
    const found = new Set<DayPart>();
    const txt = (me?.specialization || '').toLowerCase();
    if (txt.includes('subax')) found.add('subax');
    if (txt.includes('galab')) found.add('galab');
    if (txt.includes('habeen')) found.add('habeen');
    if (found.size === 0) {
      for (const sl of mySlots) {
        const sh = (classById.get(sl.classId)?.shift || '').toLowerCase();
        if (sh.includes('subax')) found.add('subax');
        else if (sh.includes('galab')) found.add('galab');
        else if (sh.includes('habeen')) found.add('habeen');
      }
    }
    return (['subax', 'galab', 'habeen'] as DayPart[]).filter((x) => found.has(x));
  }, [me, mySlots, classById]);
  // Haddii waqtiga hadda uu ka mid yahay waqtiyada macallinka, kaas ayaa la qaadanayaa; haddii kale waqtigiisa koowaad.
  const part: DayPart = myShifts.length === 0 || myShifts.includes(clockPart) ? clockPart : myShifts[0];
  const SHIFT_LABEL: Record<DayPart, string> = { subax: 'Subax', galab: 'Galab', habeen: 'Habeen' };
  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const slotState = (range: string) => {
    const [a, b] = (range || '').split('-');
    const s = toMin(a || ''),
      e = toMin(b || '');
    if (Number.isNaN(s) || Number.isNaN(e)) return 'unknown' as const;
    if (nowMin >= e) return 'done' as const;
    if (nowMin >= s) return 'now' as const;
    return 'next' as const;
  };
  const firstUpcoming = todaySlots.findIndex((s) => slotState(s.timeRange) === 'next');

  const openExamCount = useMemo(() => exams.filter((e) => e.status !== 'Archived').length, [exams]);
  const remaining = classCount - takenCount;
  const pct = classCount ? Math.round((takenCount / classCount) * 100) : 0;

  const openAttendance = () => navigateToSubmenu('attendance', 'students', undefined, 'attendance_students');
  const openResults = () => navigateToSubmenu('exams', 'marks_entry', undefined, 'exams_marks_entry');

  const dateLabel = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const hijri = hijriLabel(now);
  const firstName = (me?.fullName || currentUser?.fullName || '').split(' ')[0];
  const title = me?.gender === 'Female' ? 'Macallimad' : 'Macallin';
  const seed = (currentUser?.id || '').split('').reduce((n, ch) => n + ch.charCodeAt(0), 0);
  const dayOfYear = Math.floor((now.getTime() - new Date(now.getFullYear(), 0, 0).getTime()) / 86_400_000);
  const list = (schoolBrand(settings).isKhadiija ? RESPONSIBILITY : RESPONSIBILITY_GENERAL)[part];
  const reminder = list[(dayOfYear + seed) % list.length];
  const PartIcon = part === 'subax' ? Sun : part === 'galab' ? Sunset : Moon;

  const duties = [
    {
      done: classCount > 0 && remaining === 0,
      text:
        classCount === 0
          ? 'Fasal arday leh weli ma jiro'
          : remaining > 0
          ? `Qaado xaadiriska ${remaining} fasal`
          : 'Xaadiriska maanta waa la dhammeeyey',
      onClick: openAttendance,
    },
    {
      done: todaySlots.length > 0 && todaySlots.every((s) => slotState(s.timeRange) === 'done'),
      text:
        todaySlots.length === 0
          ? 'Maanta cashar jadwalka kuguma qorna'
          : `Dhig ${todaySlots.length} cashar oo maanta jadwalkaaga ku jira`,
    },
    {
      done: false,
      text: openExamCount > 0 ? `Geli buundooyinka ${openExamCount} imtixaan oo furan` : 'Imtixaan furan hadda ma jiro',
      onClick: openExamCount > 0 ? openResults : undefined,
    },
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Greeting + masuuliyad */}
      <section className="dash-rise relative overflow-hidden rounded-[24px] bg-[#005A51] text-white p-6 sm:p-8">
        <div className="pointer-events-none absolute -right-16 -top-24 w-72 h-72 rounded-full bg-white/[0.06]" />
        <div className="pointer-events-none absolute right-40 -bottom-28 w-56 h-56 rounded-full bg-[#FCA700]/10" />
        <svg viewBox="0 0 200 200" className="absolute right-6 top-6 w-24 h-24 opacity-20 dash-float" aria-hidden="true">
          <path d="M112 30a70 70 0 1 0 0 140 56 56 0 1 1 0-140z" fill="#FCA700" />
          <path d="M146 76l6 13 14 1.5-10.5 9.5 3 14-12.5-7.2-12.5 7.2 3-14L126 90.5l14-1.5z" fill="#FCA700" />
        </svg>
        <div className="relative space-y-3 max-w-3xl">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] font-semibold text-[#A7D7D1]">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays className="w-4 h-4" />
              {dateLabel}
            </span>
            {hijri && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FCA700]/15 px-2.5 py-0.5 text-[#FFD580]">
                <Moon className="w-3.5 h-3.5" />
                {hijri}
              </span>
            )}
          </div>
          <p className="text-[14px] font-medium text-[#A7D7D1] inline-flex items-center gap-1.5">
            <PartIcon className="w-4 h-4 text-[#FCA700]" />
            Assalaamu calaykum · {GREETING[part]}
          </p>
          {myShifts.length > 0 && (
            <p className="inline-flex items-center gap-1.5 rounded-full bg-[#FCA700] px-3 py-1 text-[12px] font-bold text-[#00463F]">
              <Clock className="w-3.5 h-3.5" />
              Ku soo dhawoow shaqada{' '}
              {myShifts.length === 1
                ? { subax: 'Subaxda', galab: 'Galabta', habeen: 'Habeenka' }[myShifts[0]]
                : myShifts.map((x) => SHIFT_LABEL[x]).join(' & ')}
            </p>
          )}
          <h2 className="text-2xl sm:text-[32px] leading-tight font-extrabold tracking-tight">
            {title} {firstName}
            <span className="text-[#FCA700]">!</span>
          </h2>
          <div className="rounded-2xl bg-white/10 border border-white/15 px-4 py-3 flex items-start gap-3">
            <Sparkles className="w-5 h-5 text-[#FCA700] shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-[14px] sm:text-[15px] font-semibold leading-snug">{reminder}</p>
              <p className="mt-1.5 text-[15px] text-[#FFD580] font-arabic" dir="rtl" lang="ar">
                «خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ» <span className="text-[11px] text-[#A7D7D1]">(رواه البخاري)</span>
              </p>
            </div>
          </div>
          <p className="text-[12px] text-[#A7D7D1]">{settings.institutionName}</p>
        </div>
      </section>

      {showWeek ? (
        <section className="space-y-4">
          <div className="dash-rise flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-extrabold text-[#0F2A27] dark:text-white">Jadwalkayga Toddobaadka</h2>
              <p className="text-[12px] text-slate-500 dark:text-slate-400">
                {mySlots.length} cashar toddobaadkii · maanta waa {dayName}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigateToSubmenu('dashboard', 'overview', undefined, 'dashboard_overview')}
              className="text-xs font-bold px-3 py-2 rounded-xl bg-[#E6F6F4] text-[#005A51] dark:bg-teal-950/60 dark:text-teal-300 hover:bg-[#d5efeb]"
            >
              ← Dashboard
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {weekDays.map((d, di) => {
              const slots = mySlots.filter((s) => s.day === d);
              const isToday = d === dayName;
              return (
                <div
                  key={d}
                  className={`dash-rise dash-card rounded-[20px] border p-4 ${
                    isToday
                      ? 'bg-[#005A51] border-[#005A51] text-white shadow-[0_10px_24px_rgba(0,64,56,0.2)]'
                      : 'bg-white dark:bg-slate-900 border-[#E3EDEB] dark:border-slate-800 shadow-[0_6px_18px_rgba(0,64,56,0.06)]'
                  }`}
                  style={{ animationDelay: `${di * 60}ms` }}
                >
                  <div className="flex items-center justify-between mb-3">
                    <h3 className={`text-[15px] font-extrabold ${isToday ? 'text-white' : 'text-[#0F2A27] dark:text-slate-100'}`}>
                      {d}
                    </h3>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                        isToday ? 'bg-[#FCA700] text-[#00463F]' : 'bg-[#E6F6F4] text-[#005A51] dark:bg-teal-950/60 dark:text-teal-300'
                      }`}
                    >
                      {isToday ? 'Maanta · ' : ''}
                      {slots.length} cashar
                    </span>
                  </div>
                  {slots.length === 0 ? (
                    <p className={`text-[12px] ${isToday ? 'text-[#A7D7D1]' : 'text-slate-400'}`}>Cashar ma jiro.</p>
                  ) : (
                    <ul className="space-y-2">
                      {slots.map((s) => {
                        const cls = classById.get(s.classId);
                        const sub = subjectById.get(s.subjectId);
                        return (
                          <li
                            key={s.id}
                            className={`flex items-center gap-2.5 rounded-xl px-2.5 py-2 ${
                              isToday ? 'bg-white/10' : 'bg-[#F7FBFA] dark:bg-slate-800/50'
                            }`}
                          >
                            <span
                              className={`w-8 h-8 rounded-lg flex items-center justify-center text-[13px] font-extrabold shrink-0 ${
                                isToday ? 'bg-[#FCA700] text-[#00463F]' : 'bg-[#E6F6F4] text-[#005A51] dark:bg-teal-950/60 dark:text-teal-300'
                              }`}
                            >
                              {s.period}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className={`font-arabic text-[19px] leading-[1.5] font-bold truncate ${isToday ? 'text-white' : 'text-slate-900 dark:text-slate-100'}`} dir="rtl" lang="ar" style={{ textAlign: 'left' }}>
                                {sub ? sub.nameArabic || sub.nameSomali : s.subjectId}
                              </p>
                              <p className={`text-[11px] truncate ${isToday ? 'text-[#A7D7D1]' : 'text-slate-500 dark:text-slate-400'}`}>
                                {cls ? (
                                  <>
                                    <bdi className="font-arabic text-[15px]" lang="ar">{cls.name}</bdi> · {cls.shift || 'Subax'}
                                  </>
                                ) : (
                                  s.classId
                                )}
                                {s.roomNumber ? ` · ${s.roomNumber}` : ''}
                              </p>
                            </div>
                            <span className={`text-[11px] font-bold font-mono-numbers shrink-0 ${isToday ? 'text-[#FFD580]' : 'text-[#005A51] dark:text-teal-300'}`}>
                              {time12(s.timeRange)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <>
          {/* Jadwalka maanta */}
          <section
            className="dash-rise dash-card rounded-[20px] bg-white dark:bg-slate-900 border border-[#E3EDEB] dark:border-slate-800 shadow-[0_6px_18px_rgba(0,64,56,0.06)] p-5"
            style={{ animationDelay: '80ms' }}
          >
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <h3 className="text-[15px] font-bold text-[#0F2A27] dark:text-slate-100">Jadwalkaaga Maanta</h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">{dayName}</p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[#E6F6F4] text-[#005A51] dark:bg-teal-950/60 dark:text-teal-300">
                  {todaySlots.length} cashar
                </span>
                <button
                  type="button"
                  onClick={() => navigateToSubmenu('dashboard', 'my_timetable', undefined, 'dashboard_my_timetable')}
                  className="inline-flex items-center gap-1 text-[12px] font-bold px-3 py-2 rounded-xl bg-[#005A51] text-white hover:bg-[#004841]"
                >
                  <CalendarDays className="w-4 h-4" /> Toddobaadka
                </button>
              </div>
            </div>
            {todaySlots.length === 0 ? (
              <div className="rounded-2xl bg-[#F2F7F6] dark:bg-slate-800/60 px-4 py-6 text-center">
                <BookOpen className="w-7 h-7 mx-auto text-[#7FC4BB]" />
                <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                  {dayName === 'Jimce' ? 'Maanta waa Jimce. Jimce wanaagsan!' : 'Maanta cashar jadwalka kuguma qorna.'}
                </p>
              </div>
            ) : (
              <ol className="relative space-y-2.5">
                {todaySlots.map((s, i) => {
                  const st = slotState(s.timeRange);
                  const isNext = i === firstUpcoming && !todaySlots.some((x) => slotState(x.timeRange) === 'now');
                  const cls = classById.get(s.classId);
                  const sub = subjectById.get(s.subjectId);
                  const tone =
                    st === 'now'
                      ? 'border-[#005A51] bg-[#005A51] text-white'
                      : isNext
                      ? 'border-[#FCA700] bg-[#FFF8E6] dark:bg-amber-950/30'
                      : st === 'done'
                      ? 'border-[#E3EDEB] dark:border-slate-800 bg-[#F7FBFA] dark:bg-slate-800/40 opacity-70'
                      : 'border-[#E3EDEB] dark:border-slate-800 bg-white dark:bg-slate-900';
                  const muted = st === 'now' ? 'text-[#A7D7D1]' : 'text-slate-500 dark:text-slate-400';
                  return (
                    <li key={s.id} className={`flex items-center gap-3 rounded-2xl border px-3.5 py-3 transition-colors ${tone}`}>
                      <span
                        className={`w-10 h-10 rounded-xl flex flex-col items-center justify-center shrink-0 text-[10px] font-bold ${
                          st === 'now' ? 'bg-white/15 text-[#FCA700]' : 'bg-[#E6F6F4] text-[#005A51] dark:bg-teal-950/60 dark:text-teal-300'
                        }`}
                      >
                        <span className="text-[15px] leading-none font-extrabold">{s.period}</span>
                        xiis
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className={`font-arabic text-[20px] leading-[1.5] font-bold truncate ${st === 'now' ? 'text-white' : 'text-slate-900 dark:text-slate-100'}`} dir="rtl" lang="ar" style={{ textAlign: 'left' }}>
                          {sub ? sub.nameArabic || sub.nameSomali : s.subjectId}
                        </p>
                        <p className={`text-[11px] font-semibold truncate ${muted}`}>
                          {cls ? (
                                  <>
                                    <bdi className="font-arabic text-[15px]" lang="ar">{cls.name}</bdi> · {cls.shift || 'Subax'}
                                  </>
                                ) : (
                                  s.classId
                                )}
                          {s.roomNumber ? (
                            <span className="inline-flex items-center gap-0.5 ml-2">
                              <MapPin className="w-3 h-3" />
                              {s.roomNumber}
                            </span>
                          ) : null}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className={`text-[12px] font-bold font-mono-numbers ${st === 'now' ? 'text-white' : 'text-[#005A51] dark:text-teal-300'}`}>
                          {time12(s.timeRange)}
                        </p>
                        {st === 'now' && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#FCA700]">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#FCA700] animate-pulse" />
                            Hadda socda
                          </span>
                        )}
                        {isNext && <span className="text-[10px] font-bold text-[#B57400]">Kan xiga</span>}
                        {st === 'done' && <span className="text-[10px] font-semibold text-slate-400">Dhammaaday</span>}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

        {/* Two main actions */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <ActionCard
            onClick={openAttendance}
            icon={CalendarCheck}
            title="Qaado Xaadiriska"
            text={
              classCount === 0
                ? 'Fasal arday leh weli ma jiro.'
                : remaining > 0
                  ? `${remaining} fasal ayaa maanta sugaya xaadiris.`
                  : 'Dhammaan fasallada maanta waa la xaadiriyay.'
            }
            tone="teal"
          />
          <ActionCard
            onClick={openResults}
            icon={Award}
            title="Geli Natiijada"
            text={
              subjects.length === 0
                ? 'Maaddooyin weli lama diiwaangelin.'
                : openExamCount > 0
                  ? `${openExamCount} imtixaan oo furan ayaa diyaar u ah dhibcaha.`
                  : 'Imtixaan furan hadda ma jiro.'
            }
            tone="amber"
            warn={subjects.length === 0}
          />
        </section>

        {/* Today */}
        <section className="grid grid-cols-3 gap-3">
          <Metric icon={CheckCircle2} label="La xaadiriyay" value={<CountUp value={pct} format={(n) => `${Math.round(n)}%`} />} tone="from-[#005A51] to-[#00897B]" />
          <Metric icon={UserCheck} label="Joogay" value={<CountUp value={present} />} tone="from-[#0E9F6E] to-[#057A55]" />
          <Metric icon={UserX} label="Maqan" value={<CountUp value={absent} />} tone="from-[#F59E0B] to-[#E5484D]" />
        </section>
        {/* Masuuliyadaha maanta */}
        <section
          className="dash-rise dash-card rounded-[20px] bg-white dark:bg-slate-900 border border-[#E3EDEB] dark:border-slate-800 shadow-[0_6px_18px_rgba(0,64,56,0.06)] p-5"
          style={{ animationDelay: '200ms' }}
        >
          <h3 className="text-[15px] font-bold text-[#0F2A27] dark:text-slate-100 mb-4">Masuuliyadahaaga Maanta</h3>
          <ul className="space-y-2.5">
            {duties.map((d, i) => (
              <li key={i}>
                <button
                  type="button"
                  onClick={d.onClick}
                  disabled={!d.onClick}
                  className="w-full flex items-start gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-[#F2F7F6] dark:hover:bg-slate-800/60 disabled:hover:bg-transparent transition-colors"
                >
                  {d.done ? (
                    <CheckCircle2 className="w-5 h-5 text-[#0E9F6E] shrink-0" />
                  ) : (
                    <Circle className="w-5 h-5 text-[#FCA700] shrink-0" />
                  )}
                  <span
                    className={`text-[13px] font-semibold ${
                      d.done ? 'text-slate-400 line-through' : 'text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {d.text}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-4 rounded-2xl bg-[#F2F7F6] dark:bg-slate-800/60 p-4">
            <div className="flex items-baseline justify-between text-[12px] font-bold">
              <span className="text-slate-600 dark:text-slate-300">Xaadiriska maanta</span>
              <span className="text-[#005A51] dark:text-teal-300 font-mono-numbers">
                {takenCount}/{classCount} fasal
              </span>
            </div>
            <div className="mt-2 h-2.5 rounded-full bg-white dark:bg-slate-900 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#005A51] to-[#14A38B] transition-all duration-700"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        </section>

        </>
      )}
    </div>
  );
};

const ActionCard: React.FC<{
  onClick: () => void;
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  text: string;
  tone: 'teal' | 'amber';
  warn?: boolean;
}> = ({ onClick, icon: Icon, title, text, tone, warn }) => {
  const teal = tone === 'teal';
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group text-left rounded-3xl p-6 border shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
        teal
          ? 'bg-white dark:bg-slate-900 border-teal-100 dark:border-teal-900/60 focus-visible:ring-[#005A51]'
          : 'bg-white dark:bg-slate-900 border-amber-100 dark:border-amber-900/50 focus-visible:ring-amber-400'
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <span
          className={`inline-flex items-center justify-center w-14 h-14 rounded-2xl ${
            teal ? 'bg-[#005A51] text-white' : 'bg-amber-400 text-slate-900'
          }`}
        >
          <Icon className="w-7 h-7" />
        </span>
        <ArrowRight
          className={`w-5 h-5 mt-1 transition-transform duration-200 group-hover:translate-x-1 ${
            teal ? 'text-[#005A51] dark:text-teal-400' : 'text-amber-500'
          }`}
        />
      </div>
      <p className="mt-5 text-lg font-bold text-slate-900 dark:text-slate-100">{title}</p>
      <p className={`mt-1 text-sm flex items-center gap-1.5 ${warn ? 'text-amber-700 dark:text-amber-400' : 'text-slate-500 dark:text-slate-400'}`}>
        {warn && <AlertTriangle className="w-4 h-4 shrink-0" />}
        {text}
      </p>
    </button>
  );
};

const Metric: React.FC<{ icon: React.ComponentType<{ className?: string }>; label: string; value: React.ReactNode; tone: string }> = ({
  icon: Icon,
  label,
  value,
  tone,
}) => (
  <div className={`dash-card relative overflow-hidden rounded-[20px] bg-gradient-to-br ${tone} text-white px-4 py-4 shadow-[0_10px_24px_rgba(0,64,56,0.15)]`}>
    <span className="pointer-events-none absolute -right-6 -top-8 w-20 h-20 rounded-full bg-white/10" />
    <div className="relative flex items-center gap-1.5 text-[11px] font-semibold text-white/90">
      <Icon className="w-4 h-4" />
      {label}
    </div>
    <p className="relative mt-1 text-2xl font-extrabold font-mono-numbers">{value}</p>
  </div>
);
