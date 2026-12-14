import React, { useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { SchoolClass, UserAccount } from '../../types';
import { X } from 'lucide-react';

const label = (c: SchoolClass) => `${c.name} (${c.section}) · ${c.shift || 'Subax'}`;
const SHIFT_ORDER: Record<string, number> = { Subax: 0, Galab: 1, Habeen: 2 };
const sortCls = (a: SchoolClass, b: SchoolClass) =>
  (SHIFT_ORDER[a.shift || 'Subax'] ?? 3) - (SHIFT_ORDER[b.shift || 'Subax'] ?? 3) || a.name.localeCompare(b.name);

const Shell: React.FC<{ title: string; subtitle: string; onClose: () => void; footer: React.ReactNode; children: React.ReactNode }> = ({
  title,
  subtitle,
  onClose,
  footer,
  children,
}) => (
  <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-start justify-center p-4">
    <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-3xl w-full border border-slate-200 dark:border-slate-800 text-xs my-10">
      <div className="flex items-start justify-between px-5 py-3 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">{title}</h3>
          <p className="text-[11px] text-slate-500 mt-0.5">{subtitle}</p>
        </div>
        <button onClick={onClose} className="text-slate-400 hover:text-slate-700">
          <X className="w-4 h-4" />
        </button>
      </div>
      <div className="p-5">{children}</div>
      <div className="flex justify-between gap-2 px-5 py-3 border-t border-slate-100 dark:border-slate-800">{footer}</div>
    </div>
  </div>
);

const Grid: React.FC<{
  items: { cls: SchoolClass; note?: string; locked?: boolean }[];
  selected: Set<string>;
  toggle: (id: string) => void;
  toggleAll: () => void;
  allLabel: string;
}> = ({ items, selected, toggle, toggleAll, allLabel }) => {
  const all = items.filter((i) => !i.locked).every((i) => selected.has(i.cls.id));
  return (
    <>
      <label className="flex items-center gap-2 mb-3 font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
        <input type="checkbox" checked={all} onChange={toggleAll} className="w-4 h-4 accent-[#005A51]" />
        {allLabel}
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-2">
        {items.map(({ cls, note, locked }) => (
          <label
            key={cls.id}
            className={`flex items-center gap-2 px-2 py-1.5 rounded-lg border ${
              selected.has(cls.id) ? 'border-teal-200 bg-teal-50/60 dark:bg-teal-950/30' : 'border-slate-200 dark:border-slate-700'
            } ${locked ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
            title={locked ? 'Arday ayaa ku jira — lama joojin karo' : ''}
          >
            <input
              type="checkbox"
              checked={selected.has(cls.id)}
              disabled={locked}
              onChange={() => toggle(cls.id)}
              className="w-4 h-4 accent-[#005A51]"
            />
            <span className="flex-1 text-slate-700 dark:text-slate-200">{label(cls)}</span>
            {note && <span className="text-[10px] text-slate-400 font-mono">{note}</span>}
          </label>
        ))}
      </div>
    </>
  );
};

/** Fasallada firfircoon / la joojiyay (kuwa arday ku jiraan lama joojin karo) */
export const ClassActivePanel: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const { allClasses, students, setClassesActive } = useApp();
  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    students.forEach((s) => {
      if (s.status === 'Active') m[s.classId] = (m[s.classId] || 0) + 1;
    });
    return m;
  }, [students]);
  const items = [...allClasses].sort(sortCls).map((cls) => ({ cls, note: `${counts[cls.id] || 0} arday`, locked: (counts[cls.id] || 0) > 0 }));
  const [sel, setSel] = useState<Set<string>>(new Set(allClasses.filter((c) => c.isActive !== false || (counts[c.id] || 0) > 0).map((c) => c.id)));
  const toggle = (id: string) => setSel((p) => {
    const n = new Set(p);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  const toggleAll = () => {
    const allOn = items.every((i) => sel.has(i.cls.id));
    setSel(new Set(allOn ? items.filter((i) => i.locked).map((i) => i.cls.id) : items.map((i) => i.cls.id)));
  };
  const emptyOn = items.filter((i) => !i.locked && sel.has(i.cls.id)).length;
  return (
    <Shell
      title="Fasallada Firfircoon (Furan / La joojiyay)"
      subtitle="Calaamadi fasallada furan. Kuwa aan la calaamadin waa la joojinayaa oo laga qarinayaa liisaska (diiwaangelin, imtixaan, xaadirin). Fasal arday ku jiro lama joojin karo."
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className="px-4 py-1.5 font-semibold text-white bg-rose-500 hover:bg-rose-600 rounded-lg">
            Ka noqo
          </button>
          <div className="flex items-center gap-3">
            <button
              onClick={() =>
                setSel(new Set(items.filter((i) => i.locked).map((i) => i.cls.id)))
              }
              className="text-[11px] font-semibold text-slate-600 hover:underline"
            >
              Jooji dhammaan fasallada madhan ({items.filter((i) => !i.locked).length})
            </button>
            <button
              onClick={() => {
                setClassesActive(Array.from(sel));
                onClose();
              }}
              className="px-4 py-1.5 font-bold text-white bg-[#005A51] hover:bg-[#00473f] rounded-lg"
            >
              Keydi ({sel.size} furan · {emptyOn} madhan)
            </button>
          </div>
        </>
      }
    >
      <Grid items={items} selected={sel} toggle={toggle} toggleAll={toggleAll} allLabel="Dhammaan fasallada" />
    </Shell>
  );
};

/** Fasallada loo furo user gaar ah (macallin iwm). Bannaan = dhammaan. */
export const UserClassAccessModal: React.FC<{ account: UserAccount; onClose: () => void }> = ({ account, onClose }) => {
  const { allClasses, classAccess, saveClassAccess } = useApp();
  const active = [...allClasses].filter((c) => c.isActive !== false).sort(sortCls);
  const current = classAccess[account.id] || [];
  const [sel, setSel] = useState<Set<string>>(new Set(current.length ? current : active.map((c) => c.id)));
  const toggle = (id: string) => setSel((p) => {
    const n = new Set(p);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  const allOn = active.every((c) => sel.has(c.id));
  const toggleAll = () => setSel(new Set(allOn ? [] : active.map((c) => c.id)));
  return (
    <Shell
      title={`Fasallada loo furay: ${account.fullName}`}
      subtitle={`${account.username} · ${account.role}. Calaamadi fasallada uu arki karo (imtixaan, dhibco, xaadirin). Haddii dhammaan la calaamadiyo, wuxuu arkayaa fasallada oo dhan.`}
      onClose={onClose}
      footer={
        <>
          <button onClick={onClose} className="px-4 py-1.5 font-semibold text-white bg-rose-500 hover:bg-rose-600 rounded-lg">
            Ka noqo
          </button>
          <button
            disabled={sel.size === 0}
            onClick={() => {
              saveClassAccess(account.id, allOn ? [] : Array.from(sel));
              onClose();
            }}
            className="px-4 py-1.5 font-bold text-white bg-[#005A51] hover:bg-[#00473f] rounded-lg disabled:opacity-40"
          >
            Keydi ({allOn ? 'dhammaan' : `${sel.size} fasal`})
          </button>
        </>
      }
    >
      <Grid items={active.map((cls) => ({ cls }))} selected={sel} toggle={toggle} toggleAll={toggleAll} allLabel="Dhammaan fasallada" />
    </Shell>
  );
};
