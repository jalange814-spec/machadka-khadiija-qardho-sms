/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { schoolBrand } from '../../utils/schoolBrand';
import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { FeePayment, StudentInvoice, FeeStructure } from '../../types';
import { downloadCSV } from '../../utils/exportCsv';
import { ReconcileTab } from './ReconcileTab';
import {
  CreditCard,
  PlusCircle,
  Printer,
  DollarSign,
  Download,
  Search,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Layers,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';

export const FeesModule: React.FC = () => {
  const {
    feeStructures,
    invoices,
    deleteInvoicesBulk,
    payments,
    students,
    classes,
    generateInvoicesBulk,
    saveFeeStructure,
    deleteFeeStructure,
    recordPayment,
    updatePayment,
    deletePayment,
    openPrint,
    settings,
    currentRole,
    currentUser,
    focusedRecordIntent,
    setFocusedRecordIntent,
    navigationIntent,
    clearNavigationIntent,
    showToast,
  } = useApp();
  const alertNoInvoice = (name: string) =>
    showToast(`${name}: ma laha biil furan. Marka hore ku dalac biil, kadib xaree lacagta.`);

  const canManageBilling =
    currentRole === 'Super Admin' ||
    currentRole === 'Administrator' ||
    currentRole === 'Accountant';

  const [activeTab, setActiveTab] = useState<'invoices' | 'payments' | 'structures' | 'reconcile'>('invoices');
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');

  useEffect(() => {
    if (focusedRecordIntent?.type === 'invoice') {
      setActiveTab('invoices');
      setFilterStatus('all');
      setSearchTerm(focusedRecordIntent.id);
      setFocusedRecordIntent(null);
    }
  }, [focusedRecordIntent, setFocusedRecordIntent]);

  useEffect(() => {
    if (navigationIntent?.module !== 'fees') return;
    if (navigationIntent.tab === 'payments' || navigationIntent.tab === 'structures' || navigationIntent.tab === 'invoices' || navigationIntent.tab === 'reconcile') {
      setActiveTab(navigationIntent.tab);
    }
    clearNavigationIntent();
  }, [navigationIntent, clearNavigationIntent]);

  // Modals
  const [isRecordPaymentOpen, setIsRecordPaymentOpen] = useState(false);
  const [isBatchInvoiceOpen, setIsBatchInvoiceOpen] = useState(false);
  const [selectedInvoiceForPayment, setSelectedInvoiceForPayment] = useState<StudentInvoice | null>(null);
  const [editingPayment, setEditingPayment] = useState<FeePayment | null>(null);
  const [paymentEditForm, setPaymentEditForm] = useState({
    amount: 0,
    paymentDate: '',
    paymentMethod: 'EVC Plus' as FeePayment['paymentMethod'],
    referenceNumber: '',
    notes: '',
  });
  const [confirmDeletePayment, setConfirmDeletePayment] = useState<FeePayment | null>(null);

  // Record Payment Form
  const [paymentForm, setPaymentForm] = useState({
    invoiceId: '',
    studentId: '',
    amount: 25,
    paymentDate: new Date().toISOString().substring(0, 10),
    paymentMethod: 'EVC Plus' as const,
    referenceNumber: `EVC-${Math.floor(100000 + Math.random() * 900000)}`,
    receivedBy: currentUser?.fullName || currentRole,
    notes: 'Lacagta bisha',
  });

  // Batch Invoice Form
  const MONTH_NAMES = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const monthOptions = (() => {
    const d = new Date();
    const list: string[] = [];
    for (let i = -3; i <= 9; i++) {
      const x = new Date(d.getFullYear(), d.getMonth() + i, 1);
      list.push(`${MONTH_NAMES[x.getMonth()]} ${x.getFullYear()}`);
    }
    return list;
  })();
  const currentMonthLabel = `${MONTH_NAMES[new Date().getMonth()]} ${new Date().getFullYear()}`;
  const defaultDue = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-10`;
  })();

  const [batchForm, setBatchForm] = useState({
    classIds: [] as string[],
    feeStructureId: feeStructures[0]?.id || '',
    month: currentMonthLabel,
    dueDate: defaultDue,
    skipFree: true,
    amountOverride: '',
  });

  // Fee structure (nooca lacagta) create / edit
  const emptyFee: Omit<FeeStructure, 'id'> & { id?: string } = {
    name: '',
    category: 'Tuition',
    amount: 0,
    academicYear: settings.academicYear,
    description: '',
  };
  const [feeForm, setFeeForm] = useState<(Omit<FeeStructure, 'id'> & { id?: string }) | null>(null);
  const [confirmDeleteFeeId, setConfirmDeleteFeeId] = useState<string | null>(null);
  const FEE_CATEGORIES: { value: FeeStructure['category']; label: string }[] = [
    { value: 'Tuition', label: 'Lacagta bisha (Tuition)' },
    { value: 'Admission', label: 'Diiwaangelin (Admission)' },
    { value: 'Exam', label: 'Imtixaan (Exam)' },
    { value: 'Books_Uniform', label: 'Buugaag & Dirays' },
    { value: 'Transport', label: 'Gaadiid (Transport)' },
    { value: 'Other', label: 'Kale (Other)' },
  ];
  const categoryLabel = (c: string) => FEE_CATEGORIES.find((x) => x.value === c)?.label || c;

  const batchClassIds = batchForm.classIds;
  const activeCountByClass = (id: string) => students.filter((st) => st.status === 'Active' && st.classId === id).length;
  const toggleBatchClass = (id: string) =>
    setBatchForm((b) => ({
      ...b,
      classIds: b.classIds.includes(id) ? b.classIds.filter((x) => x !== id) : [...b.classIds, id],
    }));
  // Fasallada oo la isku geeyay heer heer (Subax + Galab isku saf)
  const classLevels = (() => {
    const map = new Map<string, typeof classes>();
    classes.forEach((c) => {
      const k = c.name.trim();
      map.set(k, [...(map.get(k) || []), c]);
    });
    return Array.from(map.entries());
  })();
  const batchStudents = students.filter((st) => st.status === 'Active' && batchClassIds.includes(st.classId));
  const batchFreeCount = batchStudents.filter((st) => /lacag la'aan|\(free\)/i.test(st.notes || '')).length;
  const batchFee = feeStructures.find((f) => f.id === batchForm.feeStructureId) || feeStructures[0];
  const batchAmount = Number(batchForm.amountOverride) > 0 ? Number(batchForm.amountOverride) : batchFee?.amount || 0;
  const batchBillable = batchForm.skipFree ? batchStudents.length - batchFreeCount : batchStudents.length;

  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<Set<string>>(new Set());
  const [confirmBulkInvoiceDelete, setConfirmBulkInvoiceDelete] = useState(false);
  const canDeleteInvoices = currentRole === 'Super Admin' || currentRole === 'Administrator';

  const filteredInvoices = invoices.filter((inv) => {
    const student = students.find((s) => s.id === inv.studentId);
    const matchesSearch =
      inv.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      inv.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      student?.fullName.toLowerCase().includes(searchTerm.toLowerCase()) ||
      student?.id.toLowerCase().includes(searchTerm.toLowerCase());

    const matchesStatus = filterStatus === 'all' || inv.status === filterStatus;
    return matchesSearch && matchesStatus;
  });

  const handleOpenPaymentForInvoice = (inv: StudentInvoice) => {
    setSelectedInvoiceForPayment(inv);
    setPaymentForm({
      invoiceId: inv.id,
      studentId: inv.studentId,
      amount: inv.balance,
      paymentDate: new Date().toISOString().substring(0, 10),
      paymentMethod: 'EVC Plus',
      referenceNumber: `EVC-${Math.floor(100000 + Math.random() * 900000)}`,
      receivedBy: currentUser?.fullName || currentRole,
      notes: `Lacag-bixinta: ${inv.title}`,
    });
    setIsRecordPaymentOpen(true);
  };

  const handleSubmitPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentForm.invoiceId || paymentForm.amount <= 0) return;

    const createdPayment = recordPayment(paymentForm);
    setIsRecordPaymentOpen(false);

    // Offer to print receipt
    const student = students.find((s) => s.id === paymentForm.studentId);
    const inv = invoices.find((i) => i.id === paymentForm.invoiceId);
    openPrint({
      type: 'payment_receipt',
      payment: createdPayment,
      student,
      invoice: inv,
    });
  };

  const handleExecuteBatchInvoices = (e: React.FormEvent) => {
    e.preventDefault();
    if (!batchFee) return;
    generateInvoicesBulk({
      feeStructureId: batchFee.id,
      classIds: batchClassIds,
      month: batchForm.month,
      dueDate: batchForm.dueDate,
      skipFree: batchForm.skipFree,
      amountOverride: Number(batchForm.amountOverride) > 0 ? Number(batchForm.amountOverride) : undefined,
    });
    setIsBatchInvoiceOpen(false);
  };

  const handleExportInvoicesCSV = () => {
    const headers = [
      'Invoice ID',
      'Student ID',
      'Student Name',
      'Title / Fee',
      'Due Date',
      'Total Amount ($)',
      'Paid Amount ($)',
      'Balance ($)',
      'Status',
      'Month',
    ];
    const rows = filteredInvoices.map((inv) => {
      const st = students.find((s) => s.id === inv.studentId);
      return [
        inv.id,
        inv.studentId,
        st?.fullName || 'N/A',
        inv.title,
        inv.dueDate,
        inv.amount,
        inv.paidAmount,
        inv.balance,
        inv.status,
        inv.month,
      ];
    });
    downloadCSV(`biilasha_${schoolBrand(settings).slug}_${new Date().toISOString().substring(0, 10)}.csv`, headers, rows);
  };

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800 shadow-2xs">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
            Biilasha & Rasiidadka (Fee Billing & Invoices)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Maamulka khidmadaha waxbarashada, soo saaridda biilasha kooxeed (Batch Invoices), iyo bixinta rasiidadka.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
          <button
            onClick={handleExportInvoicesCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            Soo Degso CSV
          </button>
          {canManageBilling && (
            <button
              onClick={() => setFeeForm({ ...emptyFee })}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#005A51] dark:text-teal-300 bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 hover:bg-teal-100 rounded-lg transition-colors"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              Nooc Lacag Cusub
            </button>
          )}
          {canManageBilling && (
            <button
              onClick={() => {
                if (feeStructures.length === 0) {
                  setActiveTab('structures');
                  setFeeForm({ ...emptyFee });
                  return;
                }
                setBatchForm((b) => ({ ...b, feeStructureId: b.feeStructureId || feeStructures[0].id }));
                setIsBatchInvoiceOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-900 bg-amber-400 hover:bg-amber-300 rounded-lg shadow-xs transition-colors"
            >
              <Layers className="w-3.5 h-3.5" />
              Ku Dalac Biilal Ardayda
            </button>
          )}
          <button
            onClick={() => {
              const firstUnpaid = invoices.find((i) => i.balance > 0) || invoices[0];
              if (firstUnpaid) handleOpenPaymentForInvoice(firstUnpaid);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#005A51] hover:bg-[#004841] rounded-lg shadow-xs transition-colors"
          >
            <DollarSign className="w-3.5 h-3.5" />
            Xaree Lacag-bixin
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2 overflow-x-auto">
        <div className="flex gap-2 text-xs font-semibold whitespace-nowrap">
          <button
            onClick={() => setActiveTab('invoices')}
            className={`px-3 py-1.5 rounded-lg transition-colors ${
              activeTab === 'invoices' ? 'bg-[#005A51] text-white' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Liiska Biilasha ({invoices.length})
          </button>
          <button
            onClick={() => setActiveTab('payments')}
            className={`px-3 py-1.5 rounded-lg transition-colors ${
              activeTab === 'payments' ? 'bg-[#005A51] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Rasiidadka La Qabtay ({payments.length})
          </button>
          <button
            onClick={() => setActiveTab('structures')}
            className={`px-3 py-1.5 rounded-lg transition-colors ${
              activeTab === 'structures' ? 'bg-[#005A51] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            Qaab-dhismeedka Khidmadaha
          </button>
          {canManageBilling && (
            <button
              onClick={() => setActiveTab('reconcile')}
              className={`px-3 py-1.5 rounded-lg transition-colors ${
                activeTab === 'reconcile' ? 'bg-[#005A51] text-white' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Barbar dhig Merchant (EVC)
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: INVOICES LIST */}
      {activeTab === 'invoices' && (
        <div className="space-y-4">
          {/* Filters Bar */}
          <div className="flex flex-wrap items-center gap-3 bg-white p-3 rounded-xl border border-slate-200 text-xs">
            <div className="flex-1 min-w-[200px] relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Raadi biil, arday, ama lambar..."
                className="w-full pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-slate-800"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-slate-400">Xaaladda:</span>
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800 font-medium"
              >
                <option value="all">Dhammaan</option>
                <option value="Paid">La Bixiyay (Paid)</option>
                <option value="Partial">Qeyb La Bixiyay (Partial)</option>
                <option value="Unpaid">Aan La Bixin (Unpaid)</option>
                <option value="Overdue">Dhaaftay (Overdue)</option>
              </select>
            </div>
            {canDeleteInvoices && filteredInvoices.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setConfirmBulkInvoiceDelete(false);
                  setSelectedInvoiceIds(new Set(filteredInvoices.map((i) => i.id)));
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg font-semibold border border-rose-200 text-rose-700 bg-rose-50 hover:bg-rose-100"
              >
                <Trash2 className="w-3.5 h-3.5" /> Dooro dhammaan ({filteredInvoices.length})
              </button>
            )}
          </div>

          {/* Bulk delete bar */}
          {canDeleteInvoices && selectedInvoiceIds.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 p-3 rounded-xl text-xs">
              <span className="font-bold text-rose-800 dark:text-rose-300">{selectedInvoiceIds.size} biil ayaa la doortay</span>
              {confirmBulkInvoiceDelete ? (
                <>
                  <span className="text-rose-700 dark:text-rose-300">
                    Ma hubtaa? Biilasha lacag lagu bixiyay lama tirtirayo.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      deleteInvoicesBulk(Array.from(selectedInvoiceIds));
                      setSelectedInvoiceIds(new Set());
                      setConfirmBulkInvoiceDelete(false);
                    }}
                    className="px-3 py-1.5 rounded-lg font-bold text-white bg-rose-600 hover:bg-rose-700"
                  >
                    Haa, tirtir
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmBulkInvoiceDelete(false)}
                    className="px-3 py-1.5 rounded-lg font-semibold bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
                  >
                    Maya
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setConfirmBulkInvoiceDelete(true)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg font-bold text-white bg-rose-600 hover:bg-rose-700"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Tirtir kuwa la doortay
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedInvoiceIds(new Set())}
                    className="px-3 py-1.5 rounded-lg font-semibold text-slate-600 dark:text-slate-300 underline"
                  >
                    Ka saar doorashada
                  </button>
                </>
              )}
            </div>
          )}

          {/* Invoices Table */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  {canDeleteInvoices && (
                    <th className="pl-4 py-3 w-8">
                      <input
                        type="checkbox"
                        title="Dooro dhammaan (liiska hadda muuqda)"
                        checked={filteredInvoices.length > 0 && filteredInvoices.every((i) => selectedInvoiceIds.has(i.id))}
                        onChange={(e) => {
                          setConfirmBulkInvoiceDelete(false);
                          setSelectedInvoiceIds(e.target.checked ? new Set(filteredInvoices.map((i) => i.id)) : new Set());
                        }}
                        className="rounded border-slate-300 text-[#005A51]"
                      />
                    </th>
                  )}
                  <th className="px-4 py-3">Biilka (Invoice ID)</th>
                  <th className="px-4 py-3">Ardayga (Student)</th>
                  <th className="px-3 py-3">Fahfaahinta</th>
                  <th className="px-3 py-3 text-right">Cadadka ($)</th>
                  <th className="px-3 py-3 text-right">La Bixiyay ($)</th>
                  <th className="px-3 py-3 text-right">Baaqiga ($)</th>
                  <th className="px-3 py-3 text-center">Xaaladda</th>
                  <th className="px-4 py-3 text-right">Ficil</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredInvoices.map((inv) => {
                  const st = students.find((s) => s.id === inv.studentId);

                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/70 transition-colors">
                      {canDeleteInvoices && (
                        <td className="pl-4 py-3">
                          <input
                            type="checkbox"
                            checked={selectedInvoiceIds.has(inv.id)}
                            onChange={() => {
                              setConfirmBulkInvoiceDelete(false);
                              setSelectedInvoiceIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(inv.id)) next.delete(inv.id);
                                else next.add(inv.id);
                                return next;
                              });
                            }}
                            className="rounded border-slate-300 text-[#005A51]"
                          />
                        </td>
                      )}
                      <td className="px-4 py-3 font-mono-numbers font-bold text-[#005A51]">
                        {inv.id}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{st?.fullName || 'Arday'}</div>
                        <div className="text-[11px] font-mono-numbers text-slate-400">{inv.studentId}</div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-medium text-slate-800">{inv.title}</div>
                        <div className="text-[11px] text-slate-400">Due: {inv.dueDate}</div>
                      </td>
                      <td className="px-3 py-3 text-right font-mono-numbers font-bold text-slate-900">
                        ${inv.amount.toFixed(2)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono-numbers text-emerald-700 font-semibold">
                        ${inv.paidAmount.toFixed(2)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono-numbers font-bold text-red-600">
                        ${inv.balance.toFixed(2)}
                      </td>
                      <td className="px-3 py-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            inv.status === 'Paid'
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : inv.status === 'Partial'
                              ? 'bg-blue-50 text-blue-800 border border-blue-200'
                              : inv.status === 'Overdue'
                              ? 'bg-red-50 text-red-800 border border-red-200'
                              : 'bg-slate-100 text-slate-700 border border-slate-200'
                          }`}
                        >
                          {inv.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {inv.balance > 0 ? (
                          <button
                            onClick={() => handleOpenPaymentForInvoice(inv)}
                            className="px-2.5 py-1 bg-[#005A51] text-white hover:bg-[#004841] rounded text-[11px] font-semibold transition-colors shadow-2xs"
                          >
                            Xaree
                          </button>
                        ) : (
                          <span className="text-[11px] text-emerald-700 font-semibold">Dhammaystiran</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: PAYMENTS & OFFICIAL RECEIPTS */}
      {activeTab === 'payments' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                  <th className="px-4 py-3">Rasiidka (Receipt ID)</th>
                  <th className="px-4 py-3">Ardayga (Student)</th>
                  <th className="px-3 py-3">Taariikhda & Habka</th>
                  <th className="px-3 py-3">Reference No</th>
                  <th className="px-3 py-3 text-right">Cadadka La Bixiyay</th>
                  <th className="px-4 py-3 text-right">Daabac / Wax Ka Beddel</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                      Ma jiro wax rasiid lacag-bixin ah oo hadda diiwaangashan ($0.00).
                    </td>
                  </tr>
                ) : (
                  payments.map((p) => {
                    const st = students.find((s) => s.id === p.studentId);
                    const inv = invoices.find((i) => i.id === p.invoiceId);

                    return (
                      <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3 font-mono-numbers font-bold text-[#005A51]">
                          {p.id}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-bold text-slate-900">{st?.fullName || 'Arday'}</div>
                          <div className="text-[11px] text-slate-400 font-mono-numbers">{p.studentId}</div>
                        </td>
                        <td className="px-3 py-3">
                          <span className="font-medium text-slate-800 block">{p.paymentMethod}</span>
                          <span className="text-[11px] text-slate-400 font-mono-numbers">{p.paymentDate}</span>
                        </td>
                        <td className="px-3 py-3 font-mono-numbers text-slate-600">
                          {p.referenceNumber}
                        </td>
                        <td className="px-3 py-3 text-right font-mono-numbers font-bold text-[#005A51] text-sm">
                          ${p.amount.toFixed(2)}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              onClick={() =>
                                openPrint({
                                  type: 'payment_receipt',
                                  payment: p,
                                  student: st,
                                  invoice: inv,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1 bg-teal-50 text-[#005A51] hover:bg-teal-100 border border-teal-200 rounded text-[11px] font-bold transition-colors"
                            >
                              <Printer className="w-3 h-3" />
                              Rasiid
                            </button>
                            {canManageBilling && (
                              <>
                                <button
                                  onClick={() => {
                                    setEditingPayment(p);
                                    setPaymentEditForm({
                                      amount: p.amount,
                                      paymentDate: p.paymentDate,
                                      paymentMethod: p.paymentMethod,
                                      referenceNumber: p.referenceNumber,
                                      notes: p.notes || '',
                                    });
                                  }}
                                  className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                                  title="Wax ka beddel rasiidka"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  onClick={() => setConfirmDeletePayment(p)}
                                  className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                                  title="Tirtir rasiidka"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: FEE STRUCTURES */}
      {activeTab === 'structures' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Noocyada Lacagta (Fee Types)</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Adigu samee noocyada lacagta: lacagta bisha, diiwaangelinta, imtixaanka iwm. Kadib ku dalac ardayda.
              </p>
            </div>
            {canManageBilling && (
              <button
                onClick={() => setFeeForm({ ...emptyFee })}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-[#005A51] hover:bg-[#004841] rounded-lg shadow-xs"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                Abuur Nooc Lacag
              </button>
            )}
          </div>

          {feeStructures.length === 0 ? (
            <div className="bg-white dark:bg-slate-900 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500 dark:text-slate-400">
              Weli nooc lacag lama samayn. Riix <b>Abuur Nooc Lacag</b>, tusaale: <i>Lacagta Bisha – $10</i>.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {feeStructures.map((f) => {
                const used = invoices.filter((i) => i.feeStructureId === f.id).length;
                return (
                  <div
                    key={f.id}
                    className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-5 shadow-2xs flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold text-[#005A51] dark:text-teal-300 bg-teal-50 dark:bg-teal-950/60 px-2 py-0.5 rounded">
                          {categoryLabel(f.category)}
                        </span>
                        {canManageBilling && (
                          <span className="flex items-center gap-1">
                            <button
                              onClick={() => setFeeForm({ ...f })}
                              title="Wax ka beddel"
                              className="p-1.5 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-md"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {confirmDeleteFeeId === f.id ? (
                              <>
                                <button
                                  onClick={() => {
                                    deleteFeeStructure(f.id);
                                    setConfirmDeleteFeeId(null);
                                  }}
                                  className="px-2 py-1 text-[10px] font-bold bg-red-600 text-white rounded"
                                >
                                  Hubi
                                </button>
                                <button
                                  onClick={() => setConfirmDeleteFeeId(null)}
                                  className="px-2 py-1 text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 rounded"
                                >
                                  Maya
                                </button>
                              </>
                            ) : (
                              <button
                                onClick={() => setConfirmDeleteFeeId(f.id)}
                                title="Tirtir"
                                className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-md"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </span>
                        )}
                      </div>
                      <h4 className="font-bold text-slate-900 dark:text-slate-100 text-sm mt-2">{f.name}</h4>
                      {f.description && <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{f.description}</p>}
                    </div>
                    <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-end justify-between">
                      <span className="text-[11px] text-slate-400">{used} biil · {f.academicYear}</span>
                      <span className="text-2xl font-bold font-mono-numbers text-[#005A51] dark:text-teal-300">
                        ${Number(f.amount).toFixed(2)}
                      </span>
                    </div>
                    {canManageBilling && (
                      <button
                        onClick={() => {
                          setBatchForm((b) => ({ ...b, feeStructureId: f.id }));
                          setIsBatchInvoiceOpen(true);
                        }}
                        className="mt-3 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-900 bg-amber-400 hover:bg-amber-300 rounded-lg"
                      >
                        <Layers className="w-3.5 h-3.5" />
                        Ku dalac ardayda
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeTab === 'reconcile' && canManageBilling && (
        <ReconcileTab
          onRecordPayment={(studentId, amount, date, ref) => {
            const open = invoices
              .filter((i) => i.studentId === studentId && i.balance > 0)
              .sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''));
            if (open.length === 0) {
              const st = students.find((x) => x.id === studentId);
              alertNoInvoice(st?.fullName || studentId);
              return;
            }
            handleOpenPaymentForInvoice(open[0]);
            setPaymentForm((prev) => ({
              ...prev,
              amount: Math.min(amount, open[0].balance) || amount,
              paymentDate: date || prev.paymentDate,
              paymentMethod: 'EVC Plus',
              referenceNumber: ref || prev.referenceNumber,
              notes: `EVC merchant: ${open[0].title}`,
            }));
          }}
        />
      )}

      {/* Fee Type Create / Edit Modal */}
      {feeForm && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-md w-full border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">
                {feeForm.id ? 'Wax ka beddel Nooca Lacagta' : 'Abuur Nooc Lacag Cusub'}
              </h3>
              <button onClick={() => setFeeForm(null)} className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!feeForm.name.trim() || !(Number(feeForm.amount) > 0)) return;
                saveFeeStructure({ ...feeForm, name: feeForm.name.trim(), amount: Number(feeForm.amount) });
                setFeeForm(null);
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">Magaca: *</label>
                <input
                  type="text"
                  required
                  value={feeForm.name}
                  onChange={(e) => setFeeForm({ ...feeForm, name: e.target.value })}
                  placeholder="tusaale: Lacagta Bisha, Lacagta Imtixaanka..."
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">Nooca:</label>
                  <select
                    value={feeForm.category}
                    onChange={(e) => setFeeForm({ ...feeForm, category: e.target.value as FeeStructure['category'] })}
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    {FEE_CATEGORIES.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">Lacagta ($): *</label>
                  <input
                    type="number"
                    min={0.01}
                    step="0.01"
                    required
                    value={feeForm.amount || ''}
                    onChange={(e) => setFeeForm({ ...feeForm, amount: Number(e.target.value) })}
                    placeholder="10"
                    className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-mono-numbers text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">Faahfaahin (ikhtiyaari):</label>
                <input
                  type="text"
                  value={feeForm.description || ''}
                  onChange={(e) => setFeeForm({ ...feeForm, description: e.target.value })}
                  placeholder="tusaale: Bil kasta 10-ka ka hor"
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setFeeForm(null)}
                  className="px-3 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Ka noqo
                </button>
                <button type="submit" className="px-4 py-1.5 font-bold text-white bg-[#005A51] hover:bg-[#004841] rounded-lg shadow-xs">
                  {feeForm.id ? 'Keydi' : 'Abuur'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Record Payment Modal */}
      {isRecordPaymentOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full border border-slate-200 p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-sm">Xaree Lacag-bixin (Record Payment)</h3>
              <button onClick={() => setIsRecordPaymentOpen(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitPayment} className="space-y-3">
              <div>
                <label className="block text-slate-600 font-medium mb-1">Ardayga & Biilka:</label>
                <select
                  value={paymentForm.invoiceId}
                  onChange={(e) => {
                    const inv = invoices.find((i) => i.id === e.target.value);
                    if (inv) {
                      setPaymentForm({
                        ...paymentForm,
                        invoiceId: inv.id,
                        studentId: inv.studentId,
                        amount: inv.balance,
                      });
                    }
                  }}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg text-slate-800 font-semibold"
                >
                  {invoices
                    .filter((i) => i.balance > 0)
                    .map((inv) => {
                      const st = students.find((s) => s.id === inv.studentId);
                      return (
                        <option key={inv.id} value={inv.id}>
                          {st?.fullName} ({inv.title} - Baaqi: ${inv.balance})
                        </option>
                      );
                    })}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Cadadka La Bixinayo ($):</label>
                  <input
                    type="number"
                    step="0.01"
                    min={1}
                    required
                    value={paymentForm.amount}
                    onChange={(e) => setPaymentForm({ ...paymentForm, amount: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-numbers font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Habka Lacag-bixinta:</label>
                  <select
                    value={paymentForm.paymentMethod}
                    onChange={(e) => setPaymentForm({ ...paymentForm, paymentMethod: e.target.value as any })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-semibold"
                  >
                    <option value="EVC Plus">EVC Plus (Telesom / Golis)</option>
                    <option value="Salaam Bank">Salaam Somali Bank</option>
                    <option value="Dahabshiil / eDahab">Dahabshiil / eDahab</option>
                    <option value="Cash">Lacag Caddaan ah (Cash)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Reference No (Tixraaca):</label>
                  <input
                    type="text"
                    required
                    value={paymentForm.referenceNumber}
                    onChange={(e) => setPaymentForm({ ...paymentForm, referenceNumber: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-numbers"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Taariikhda:</label>
                  <input
                    type="date"
                    required
                    value={paymentForm.paymentDate}
                    onChange={(e) => setPaymentForm({ ...paymentForm, paymentDate: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-numbers"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 font-medium mb-1">Qasnajiga Xareeyay:</label>
                <input
                  type="text"
                  value={paymentForm.receivedBy}
                  onChange={(e) => setPaymentForm({ ...paymentForm, receivedBy: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-slate-600 font-medium mb-1">Faahfaahin / Xusuusin:</label>
                <textarea
                  rows={2}
                  value={paymentForm.notes}
                  onChange={(e) => setPaymentForm({ ...paymentForm, notes: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsRecordPaymentOpen(false)}
                  className="px-3 py-1.5 text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Ka noqo
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 font-bold text-white bg-[#005A51] hover:bg-[#004841] rounded-lg shadow-xs"
                >
                  Xaree & Daabac Rasiid
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Batch Invoice Modal: ku dalac biilal ardayda */}
      {isBatchInvoiceOpen && batchFee && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-xl shadow-2xl max-w-lg w-full border border-slate-200 dark:border-slate-800 p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">Ku Dalac Biilal Ardayda</h3>
              <button onClick={() => setIsBatchInvoiceOpen(false)} className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleExecuteBatchInvoices} className="space-y-3">
              <div>
                <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">Nooca Lacagta:</label>
                <select
                  value={batchFee.id}
                  onChange={(e) => setBatchForm({ ...batchForm, feeStructureId: e.target.value, amountOverride: '' })}
                  className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-semibold text-slate-900 dark:text-slate-100"
                >
                  {feeStructures.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name} — ${f.amount}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label className="text-slate-600 dark:text-slate-400 font-medium">
                    Dooro fasallada lagu dalacayo ({batchClassIds.length} la doortay):
                  </label>
                  <div className="flex gap-1">
                    {[
                      { l: 'Dhammaan', f: () => classes.map((c) => c.id) },
                      { l: 'Subax', f: () => classes.filter((c) => (c.shift || 'Subax') === 'Subax').map((c) => c.id) },
                      { l: 'Galab', f: () => classes.filter((c) => c.shift === 'Galab').map((c) => c.id) },
                      { l: 'Habeen', f: () => classes.filter((c) => c.shift === 'Habeen').map((c) => c.id) },
                      { l: 'Ka saar', f: () => [] as string[] },
                    ].map((q) => (
                      <button
                        key={q.l}
                        type="button"
                        onClick={() => setBatchForm({ ...batchForm, classIds: q.f() })}
                        className="px-2 py-1 rounded-md text-[10px] font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                      >
                        {q.l}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="max-h-56 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 divide-y divide-slate-100 dark:divide-slate-800" dir="rtl">
                  {classLevels.length === 0 && <p className="p-3 text-slate-400" dir="ltr">Fasal lama abuurin.</p>}
                  {classLevels.map(([name, list]) => (
                    <div key={name} className="flex items-center justify-between gap-2 px-3 py-2">
                      <span className="font-bold text-slate-800 dark:text-slate-100">{name}</span>
                      <span className="flex gap-1.5" dir="ltr">
                        {list.map((c) => {
                          const on = batchClassIds.includes(c.id);
                          const n = activeCountByClass(c.id);
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => toggleBatchClass(c.id)}
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[11px] font-bold transition-colors ${
                                on
                                  ? 'bg-[#005A51] border-[#005A51] text-white'
                                  : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              <span className={`w-3 h-3 rounded-sm border flex items-center justify-center ${on ? 'bg-white border-white' : 'border-slate-400'}`}>
                                {on && <span className="w-1.5 h-1.5 rounded-[1px] bg-[#005A51]" />}
                              </span>
                              {c.shift === 'Habeen' ? 'Habeen' : c.shift === 'Galab' ? 'Galab' : 'Subax'}
                              <span className="font-mono-numbers opacity-75">({n})</span>
                            </button>
                          );
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">Bisha:</label>
                  <select
                    value={batchForm.month}
                    onChange={(e) => setBatchForm({ ...batchForm, month: e.target.value })}
                    className="w-full px-2 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                  >
                    {monthOptions.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">Ugu dambayn:</label>
                  <input
                    type="date"
                    required
                    value={batchForm.dueDate}
                    onChange={(e) => setBatchForm({ ...batchForm, dueDate: e.target.value })}
                    className="w-full px-2 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-mono-numbers text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 dark:text-slate-400 font-medium mb-1">Lacag kale ($):</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={batchForm.amountOverride}
                    onChange={(e) => setBatchForm({ ...batchForm, amountOverride: e.target.value })}
                    placeholder={String(batchFee.amount)}
                    className="w-full px-2 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg font-mono-numbers text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={batchForm.skipFree}
                  onChange={(e) => setBatchForm({ ...batchForm, skipFree: e.target.checked })}
                  className="w-4 h-4 accent-[#005A51]"
                />
                Ka reeb ardayda lacag la'aanta ah (Free) — {batchFreeCount} arday
              </label>

              <div className="rounded-lg bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 p-3 flex items-center justify-between">
                <span className="text-teal-900 dark:text-teal-200">
                  <b className="font-mono-numbers">{batchBillable}</b> arday × <b className="font-mono-numbers">${batchAmount}</b>
                </span>
                <span className="text-base font-extrabold font-mono-numbers text-[#005A51] dark:text-teal-300">
                  ${(batchBillable * batchAmount).toFixed(2)}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Ardayga hore loogu dalacay isla nooca iyo bishaas mar labaad loogu ma dalacayo.
              </p>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsBatchInvoiceOpen(false)}
                  className="px-3 py-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
                >
                  Ka noqo
                </button>
                <button
                  type="submit"
                  disabled={batchBillable === 0}
                  className="px-4 py-1.5 font-bold text-slate-900 bg-amber-400 hover:bg-amber-300 rounded-lg shadow-xs disabled:opacity-50"
                >
                  Ku Dalac ({batchBillable})
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Payment Modal */}
      {editingPayment && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full border border-slate-200 p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="font-bold text-slate-900 text-sm">Wax Ka Beddel Rasiidka ({editingPayment.id})</h3>
              <button onClick={() => setEditingPayment(null)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (paymentEditForm.amount <= 0) return;
                updatePayment(editingPayment.id, paymentEditForm);
                setEditingPayment(null);
              }}
              className="space-y-3"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Cadadka ($):</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={paymentEditForm.amount}
                    onChange={(e) => setPaymentEditForm({ ...paymentEditForm, amount: Number(e.target.value) })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-numbers font-bold"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Habka Bixinta:</label>
                  <select
                    value={paymentEditForm.paymentMethod}
                    onChange={(e) =>
                      setPaymentEditForm({
                        ...paymentEditForm,
                        paymentMethod: e.target.value as FeePayment['paymentMethod'],
                      })
                    }
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                  >
                    <option value="EVC Plus">EVC Plus</option>
                    <option value="Salaam Bank">Salaam Bank</option>
                    <option value="Dahabshiil / eDahab">Dahabshiil / eDahab</option>
                    <option value="Cash">Cash</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Reference No:</label>
                  <input
                    type="text"
                    required
                    value={paymentEditForm.referenceNumber}
                    onChange={(e) => setPaymentEditForm({ ...paymentEditForm, referenceNumber: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-numbers"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 font-medium mb-1">Taariikhda:</label>
                  <input
                    type="date"
                    required
                    value={paymentEditForm.paymentDate}
                    onChange={(e) => setPaymentEditForm({ ...paymentEditForm, paymentDate: e.target.value })}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded-lg font-mono-numbers"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-600 font-medium mb-1">Faahfaahin:</label>
                <textarea
                  rows={2}
                  value={paymentEditForm.notes}
                  onChange={(e) => setPaymentEditForm({ ...paymentEditForm, notes: e.target.value })}
                  className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingPayment(null)}
                  className="px-3 py-1.5 text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Ka noqo
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 font-bold text-white bg-[#005A51] hover:bg-[#004841] rounded-lg shadow-xs"
                >
                  Keydi Isbeddelka
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Payment Confirm Modal */}
      {confirmDeletePayment && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-sm w-full border border-slate-200 p-5 space-y-4 text-xs">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="font-bold text-slate-900 text-sm">Tirtir Rasiidka ({confirmDeletePayment.id})?</h3>
                <p className="text-slate-500 mt-1">
                  Lacagta rasiidkan (${confirmDeletePayment.amount.toFixed(2)}) waa laga tirtiri doonaa dakhliga, biilka ardaygana dib ayuu u furmi doonaa.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmDeletePayment(null)}
                className="px-3 py-1.5 text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                Maya
              </button>
              <button
                type="button"
                onClick={() => {
                  deletePayment(confirmDeletePayment.id);
                  setConfirmDeletePayment(null);
                }}
                className="px-4 py-1.5 font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-xs"
              >
                Haa, Tirtir
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
