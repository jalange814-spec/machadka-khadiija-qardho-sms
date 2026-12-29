import React, { useCallback, useEffect, useState } from 'react';
import {
  School,
  Plus,
  X,
  Copy,
  CheckCircle2,
  KeyRound,
  PauseCircle,
  PlayCircle,
  FilePen,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { ProfileImageUploader } from '../common/ProfileImageUploader';
import { PLATFORM_ICON } from '../../utils/siteBrand';

/**
 * Dugsiyada (maamulaha platform-ka oo keliya): dugsi kasta wuxuu leeyahay kayd xogeed, School Code
 * iyo Super Admin u gaar ah. Halkan waxaa ka muuqda tirooyin oo keliya, ma aha xogta ardayda dugsiyada kale.
 */
interface SchoolRow {
  id: string;
  code: string;
  name: string;
  status: 'Active' | 'Suspended';
  createdAt: string;
  isDefault: boolean;
  students: number;
  teachers: number;
  users: number;
  adminUsername: string;
  logoUrl: string;
}
interface Credentials {
  title: string;
  school: string;
  code: string;
  username: string;
  tempPassword: string;
}

const LOGIN_URL = 'https://maamulka.com';
const EMPTY = {
  name: '',
  arabicName: '',
  location: '',
  phone: '',
  academicYear: String(new Date().getFullYear() + (new Date().getMonth() === 11 ? 1 : 0)),
  code: '',
  logoUrl: '',
  adminName: '',
  adminUsername: '',
};

const inputCls =
  'w-full px-3 py-2.5 min-h-[44px] bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-[#005A51]/40';

const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode; wide?: boolean }> = ({ label, hint, children, wide }) => (
  <label className={`block ${wide ? 'sm:col-span-2' : ''}`}>
    <span className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">{label}</span>
    {children}
    {hint && <span className="block text-[11px] text-slate-500 dark:text-slate-400 mt-1">{hint}</span>}
  </label>
);

export const SchoolsModule: React.FC = () => {
  const { apiFetch, showToast } = useApp();
  const [rows, setRows] = useState<SchoolRow[] | null>(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState<typeof EMPTY | null>(null);
  const [editing, setEditing] = useState<{ id: string; name: string; code: string } | null>(null);
  const [confirm, setConfirm] = useState<{ id: string; what: 'suspend' | 'reset' } | null>(null);
  const [creds, setCreds] = useState<Credentials | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await apiFetch('/api/platform/schools');
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || 'Liiska dugsiyada lama soo qaadi karo.');
      setRows(body.schools || []);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [apiFetch]);
  useEffect(() => {
    void load();
  }, [load]);

  /** Codsi hal mar ah; `null` = wuu fashilmay (fariinta waa la tusay). */
  const send = async <T,>(url: string, method: string, body?: unknown): Promise<T | null> => {
    setBusy(true);
    try {
      const res = await apiFetch(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast(data?.error || 'Codsigu wuu fashilmay.');
        return null;
      }
      return data as T;
    } catch {
      showToast('Khalad shabakad ah. Isku day mar kale.');
      return null;
    } finally {
      setBusy(false);
    }
  };

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const out = await send<{ school: { name: string; code: string }; admin: { username: string; tempPassword: string } }>(
      '/api/platform/schools',
      'POST',
      form
    );
    if (!out) return;
    setForm(null);
    setCreds({ title: 'Dugsigu waa diyaar', school: out.school.name, code: out.school.code, ...out.admin });
    void load();
  };

  const patch = async (id: string, body: Record<string, string>, done: string) => {
    const out = await send(`/api/platform/schools/${encodeURIComponent(id)}`, 'PATCH', body);
    if (!out) return;
    setEditing(null);
    setConfirm(null);
    showToast(done);
    void load();
  };

  const resetAdmin = async (s: SchoolRow) => {
    const out = await send<{ admin: { username: string; tempPassword: string } }>(
      `/api/platform/schools/${encodeURIComponent(s.id)}/reset-admin`,
      'POST'
    );
    setConfirm(null);
    if (out) setCreds({ title: 'Password cusub oo maamulaha', school: s.name, code: s.code, ...out.admin });
  };

  const copyCreds = async (c: Credentials) => {
    const text = `${c.school}\nBogga gelitaanka: ${LOGIN_URL}\nSchool Code: ${c.code}\nUsername: ${c.username}\nPassword: ${c.tempPassword}\n(Marka ugu horreysa ee aad gasho waxaa lagu weydiin doonaa inaad password-ka beddesho.)`;
    try {
      await navigator.clipboard.writeText(text);
      showToast('Xogta gelitaanka waa la koobiyeeyay.');
    } catch {
      showToast('Koobiga ma shaqayn. Gacanta ku qor.');
    }
  };

  const others = (rows || []).filter((r) => !r.isDefault);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <School className="w-5 h-5 text-[#005A51] dark:text-teal-400" /> Dugsiyada
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Dugsi kasta wuxuu leeyahay xog, School Code iyo maamule u gaar ah. Dugsi xogtiisa dugsi kale ma arko.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setCreds(null);
            setForm({ ...EMPTY });
          }}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-lg bg-[#005A51] hover:bg-[#004841] text-white text-sm font-bold"
        >
          <Plus className="w-4 h-4" /> Dugsi cusub
        </button>
      </div>

      {creds && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 dark:border-emerald-800 p-4 sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <h3 className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5" /> {creds.title}
            </h3>
            <button type="button" aria-label="Xir" onClick={() => setCreds(null)} className="p-1.5 rounded-lg hover:bg-emerald-100 dark:hover:bg-emerald-900">
              <X className="w-4 h-4" />
            </button>
          </div>
          <dl className="mt-3 grid grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
            {[
              ['Dugsiga', creds.school],
              ['School Code', creds.code],
              ['Username', creds.username],
              ['Password (ku-meel-gaar)', creds.tempPassword],
            ].map(([k, v]) => (
              <div key={k} className="bg-white dark:bg-slate-900 rounded-lg border border-emerald-200 dark:border-emerald-900 px-3 py-2 min-w-0">
                <dt className="text-[11px] text-slate-500 dark:text-slate-400">{k}</dt>
                <dd className="font-bold text-slate-900 dark:text-slate-100 break-words">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void copyCreds(creds)}
              className="inline-flex items-center gap-2 px-3.5 py-2 min-h-[44px] rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold"
            >
              <Copy className="w-4 h-4" /> Koobiyee oo u dir maamulaha
            </button>
            <p className="text-xs text-emerald-900 dark:text-emerald-200">
              Password-kan hal mar ayaa la tusayaa. Maamuluhu wuu beddelayaa marka uu gasho maamulka.com.
            </p>
          </div>
        </div>
      )}

      {form && (
        <form onSubmit={create} className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900 dark:text-slate-100">Dugsi cusub</h3>
            <button type="button" aria-label="Xir" onClick={() => setForm(null)} className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800">
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Magaca dugsiga *" wide>
              <input required minLength={3} className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="tusaale: Dugsiga Iftiin" />
            </Field>
            <Field label="Magaca Carabiga">
              <input dir="rtl" className={inputCls} value={form.arabicName} onChange={(e) => setForm({ ...form, arabicName: e.target.value })} />
            </Field>
            <Field label="Magaalada / Cinwaanka">
              <input className={inputCls} value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
            </Field>
            <Field label="Taleefanka dugsiga">
              <input className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </Field>
            <Field label="Sanad dugsiyeedka">
              <input className={inputCls} value={form.academicYear} onChange={(e) => setForm({ ...form, academicYear: e.target.value })} />
            </Field>
            <Field label="Magaca maamulaha *">
              <input required className={inputCls} value={form.adminName} onChange={(e) => setForm({ ...form, adminName: e.target.value })} />
            </Field>
            <Field label="Username-ka maamulaha *" hint="Xarfo yaryar, tiro, dhibic ama jiitin. Password-ka nidaamka ayaa abuuraya.">
              <input
                required
                pattern="[a-z0-9._\-]{3,40}"
                autoCapitalize="none"
                className={inputCls}
                value={form.adminUsername}
                onChange={(e) => setForm({ ...form, adminUsername: e.target.value.toLowerCase().trim() })}
                placeholder="tusaale: maamule"
              />
            </Field>
            <Field label="School Code" hint="Ka tag bannaan si nidaamku u doorto (4 ilaa 8 tiro).">
              <input inputMode="numeric" pattern="\d{4,8}" className={inputCls} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.trim() })} />
            </Field>
            <div className="sm:col-span-2">
              <ProfileImageUploader
                currentImageUrl={form.logoUrl || PLATFORM_ICON}
                onImageChange={(url) => setForm((f) => (f ? { ...f, logoUrl: url } : f))}
                type="logo"
                presets={[]}
                label="Astaanta dugsiga (ikhtiyaari)"
                shape="circle"
              />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={busy} className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-lg bg-[#005A51] hover:bg-[#004841] disabled:opacity-60 text-white text-sm font-bold">
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />} Abuur dugsiga
            </button>
            <button type="button" onClick={() => setForm(null)} className="px-4 py-2.5 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-300">
              Ka noqo
            </button>
          </div>
        </form>
      )}

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 dark:bg-rose-950/40 dark:border-rose-900 p-4 text-sm text-rose-800 dark:text-rose-200 flex flex-wrap items-center gap-3">
          <AlertTriangle className="w-4 h-4 shrink-0" /> <span>{error}</span>
          <button type="button" onClick={() => void load()} className="font-bold underline">
            Isku day mar kale
          </button>
        </div>
      )}
      {!rows && !error && (
        <div className="py-10 flex justify-center text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      )}

      {rows && (
        <div className="space-y-3">
          {rows.map((s) => {
            const suspended = s.status === 'Suspended';
            return (
              <div key={s.id} className={`bg-white dark:bg-slate-900 rounded-xl border p-4 ${suspended ? 'border-amber-300 dark:border-amber-800' : 'border-slate-200 dark:border-slate-800'}`}>
                <div className="flex flex-col lg:flex-row lg:items-center gap-4">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <img src={s.logoUrl || PLATFORM_ICON} alt="" className="w-12 h-12 rounded-xl object-contain bg-white border border-slate-200 dark:border-slate-700 shrink-0" />
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-slate-100 break-words leading-snug">{s.name}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {s.isDefault ? 'Dugsigaaga' : `Maamule: ${s.adminUsername || '—'}`}
                        {s.createdAt ? ` · ${s.createdAt.slice(0, 10)}` : ''}
                        {suspended && <span className="ml-2 font-bold text-amber-700 dark:text-amber-400">Waa la hakiyay</span>}
                      </p>
                    </div>
                  </div>
                  <dl className="grid grid-cols-4 gap-2 text-center lg:w-[360px]">
                    {[
                      ['Code', s.code],
                      ['Arday', s.students],
                      ['Macallin', s.teachers],
                      ['Akoon', s.users],
                    ].map(([k, v]) => (
                      <div key={k} className="rounded-lg bg-slate-50 dark:bg-slate-800 px-1 py-1.5">
                        <dd className="font-bold text-slate-900 dark:text-slate-100 text-sm tabular-nums">{v}</dd>
                        <dt className="text-[10px] text-slate-500 dark:text-slate-400">{k}</dt>
                      </div>
                    ))}
                  </dl>
                </div>

                {!s.isDefault && editing?.id !== s.id && confirm?.id !== s.id && (
                  <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2 text-xs font-semibold">
                    <button type="button" onClick={() => setEditing({ id: s.id, name: s.name, code: s.code })} className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300">
                      <FilePen className="w-3.5 h-3.5" /> Wax ka beddel
                    </button>
                    <button type="button" onClick={() => setConfirm({ id: s.id, what: 'reset' })} className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300">
                      <KeyRound className="w-3.5 h-3.5" /> Password cusub maamulaha
                    </button>
                    {suspended ? (
                      <button type="button" disabled={busy} onClick={() => void patch(s.id, { status: 'Active' }, 'Dugsiga waa la furay.')} className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-lg bg-emerald-700 text-white">
                        <PlayCircle className="w-3.5 h-3.5" /> Fur dugsiga
                      </button>
                    ) : (
                      <button type="button" onClick={() => setConfirm({ id: s.id, what: 'suspend' })} className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-lg border border-amber-300 text-amber-800 dark:text-amber-300">
                        <PauseCircle className="w-3.5 h-3.5" /> Haki
                      </button>
                    )}
                  </div>
                )}

                {editing?.id === s.id && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void patch(s.id, { name: editing.name, code: editing.code }, 'Isbeddelka waa la keydiyay.');
                    }}
                    className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 grid sm:grid-cols-[1fr_140px_auto] gap-3 items-end"
                  >
                    <Field label="Magaca dugsiga">
                      <input required minLength={3} className={inputCls} value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                    </Field>
                    <Field label="School Code">
                      <input required inputMode="numeric" pattern="\d{4,8}" className={inputCls} value={editing.code} onChange={(e) => setEditing({ ...editing, code: e.target.value.trim() })} />
                    </Field>
                    <div className="flex gap-2">
                      <button type="submit" disabled={busy} className="px-4 min-h-[44px] rounded-lg bg-[#005A51] text-white text-sm font-bold disabled:opacity-60">
                        Keydi
                      </button>
                      <button type="button" onClick={() => setEditing(null)} className="px-3 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-300">
                        Ka noqo
                      </button>
                    </div>
                  </form>
                )}

                {confirm?.id === s.id && (
                  <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center gap-3 text-sm">
                    <p className="flex-1 text-slate-700 dark:text-slate-300">
                      {confirm.what === 'suspend'
                        ? 'Qof dugsigan ka tirsan ma geli karo ilaa aad dib u furto. Xogtiisu waa kaydsan tahay.'
                        : 'Maamulaha password-kiisii hore wuu joogsanayaa, mid cusub ayaana la abuurayaa.'}
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => (confirm.what === 'suspend' ? void patch(s.id, { status: 'Suspended' }, 'Dugsiga waa la hakiyay.') : void resetAdmin(s))}
                        className="px-4 min-h-[44px] rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold disabled:opacity-60"
                      >
                        {confirm.what === 'suspend' ? 'Haa, haki' : 'Haa, abuur'}
                      </button>
                      <button type="button" onClick={() => setConfirm(null)} className="px-3 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-300">
                        Ka noqo
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {others.length === 0 && !form && (
            <p className="text-center text-sm text-slate-500 dark:text-slate-400 py-6">
              Weli dugsi kale lama abuurin. Riix “Dugsi cusub” si aad u bilowdo.
            </p>
          )}
        </div>
      )}
    </div>
  );
};
