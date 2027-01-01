'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  CalendarCheck,
  Check,
  Copy,
  KeyRound,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  UserCog,
  Users,
  Wallet,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  PageHeader,
  Select,
  Spinner,
  Tabs,
  cn,
} from '../ui';
import { QrUpload, UpiPay } from '../UpiPay';
import { useApp } from '../../lib/app-context';
import { useI18n, type TKey } from '../../lib/i18n';
import {
  addSalaryPayment,
  deleteEmployee,
  listAttendance,
  listEmployees,
  listProfiles,
  listSalaryPayments,
  markAttendance,
  regenerateInviteCode,
  saveEmployee,
  setStaffStatus,
} from '../../lib/db';
import { fmtDate, inr, monthKey, num, todayISO } from '../../lib/format';
import type { Attendance, Employee, Profile, Role, SalaryPayment } from '../../lib/types';

type TabId = 'staff' | 'attendance' | 'salary';

const ROLES: Role[] = ['owner', 'manager', 'cashier', 'worker'];
const ATT_STATUSES: Attendance['status'][] = ['present', 'absent', 'half_day', 'leave'];
const attKey = (s: Attendance['status']): TKey =>
  ({ present: 'team.present', absent: 'team.absent', half_day: 'team.halfDay', leave: 'team.leave' } as const)[s];
const roleKey = (r: string) => `role.${r}` as TKey;

interface EmployeeForm {
  id: string;
  name: string;
  phone: string;
  role: string;
  designation: string;
  salary: string;
  join_date: string;
  status: 'active' | 'inactive';
  upi_id: string;
  upi_qr: string;
}

const emptyEmp: EmployeeForm = {
  id: '',
  name: '',
  phone: '',
  role: 'worker',
  designation: '',
  salary: '',
  join_date: todayISO(),
  status: 'active',
  upi_id: '',
  upi_qr: '',
};

export default function Team() {
  const { t, lang } = useI18n();
  const { shop, profile, role, can, toast, refresh, patchShop } = useApp();

  const [tab, setTab] = useState<TabId>('staff');
  const [loading, setLoading] = useState(true);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [salaries, setSalaries] = useState<SalaryPayment[]>([]);
  const [attDate, setAttDate] = useState(todayISO());

  const [empModal, setEmpModal] = useState(false);
  const [eForm, setEForm] = useState<EmployeeForm>(emptyEmp);
  const [saving, setSaving] = useState(false);

  const [payFor, setPayFor] = useState<Employee | null>(null);
  const [payMonth, setPayMonth] = useState(monthKey());
  const [payAmount, setPayAmount] = useState('');
  const [payMode, setPayMode] = useState('cash');
  const [payNote, setPayNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const monthStart = `${monthKey()}-01`;
      const [pr, em, at, sal] = await Promise.all([
        listProfiles(shop.id),
        listEmployees(shop.id),
        listAttendance(shop.id, monthStart, todayISO()),
        listSalaryPayments(shop.id),
      ]);
      setProfiles(pr);
      setEmployees(em);
      setAttendance(at);
      setSalaries(sal);
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  }, [shop.id, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const isOwner = role === 'owner';

  /* --------------------------- invite code -------------------------- */
  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(shop.invite_code);
      toast(t('team.codeCopied'));
    } catch {
      toast(shop.invite_code, 'info');
    }
  };

  const regenCode = async () => {
    if (!window.confirm(`${t('team.regenerate')}?`)) return;
    try {
      const code = await regenerateInviteCode();
      patchShop({ invite_code: code });
      toast(`${t('team.regenerate')}: ${code}`);
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  /* ----------------------------- staff ------------------------------ */
  const changeRole = async (p: Profile, newRole: Role) => {
    try {
      await setStaffStatus(p.id, newRole, p.is_active);
      toast(t('team.roleChanged'));
      await load();
      if (p.id === profile.id) await refresh();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const toggleActive = async (p: Profile) => {
    try {
      await setStaffStatus(p.id, p.role, !p.is_active);
      toast(t('team.roleChanged'));
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  /* --------------------------- employees ---------------------------- */
  const saveEmpForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eForm.name.trim()) return toast(t('team.addEmployee'), 'error');
    setSaving(true);
    try {
      await saveEmployee(shop.id, {
        id: eForm.id || undefined,
        name: eForm.name.trim(),
        phone: eForm.phone.trim() || null,
        role: eForm.role,
        designation: eForm.designation.trim() || null,
        salary: Number(eForm.salary) || 0,
        join_date: eForm.join_date,
        status: eForm.status,
        upi_id: eForm.upi_id.trim() || null,
        upi_qr: eForm.upi_qr || null,
      });
      toast(t('team.employeeSaved'));
      setEmpModal(false);
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  const removeEmp = async (emp: Employee) => {
    if (!window.confirm(`${t('team.deleteEmployee')}\n\n${emp.name}`)) return;
    try {
      await deleteEmployee(emp.id);
      toast(t('common.deleted'), 'info');
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  /* --------------------------- attendance --------------------------- */
  const attFor = useCallback(
    (empId: string, date: string) => attendance.find((a) => a.employee_id === empId && String(a.date).slice(0, 10) === date),
    [attendance]
  );

  const setAtt = async (empId: string, status: Attendance['status']) => {
    try {
      await markAttendance(shop.id, empId, attDate, status, profile.id);
      setAttendance((prev) => {
        const rest = prev.filter((a) => !(a.employee_id === empId && String(a.date).slice(0, 10) === attDate));
        return [...rest, { id: `tmp-${empId}-${attDate}`, shop_id: shop.id, employee_id: empId, date: attDate, status, note: null }];
      });
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const markAllPresent = async () => {
    try {
      for (const emp of employees.filter((e) => e.status === 'active')) {
        await markAttendance(shop.id, emp.id, attDate, 'present', profile.id);
      }
      toast(t('team.attendanceSaved'));
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  };

  const monthSummary = useMemo(() => {
    const map = new Map<string, { p: number; a: number; h: number; l: number }>();
    for (const a of attendance) {
      const cur = map.get(a.employee_id) || { p: 0, a: 0, h: 0, l: 0 };
      if (a.status === 'present') cur.p++;
      else if (a.status === 'absent') cur.a++;
      else if (a.status === 'half_day') cur.h++;
      else cur.l++;
      map.set(a.employee_id, cur);
    }
    return map;
  }, [attendance]);

  /* ----------------------------- salary ----------------------------- */
  const lastPaid = useMemo(() => {
    const map = new Map<string, SalaryPayment>();
    for (const s of salaries) {
      if (!map.has(s.employee_id)) map.set(s.employee_id, s);
    }
    return map;
  }, [salaries]);

  const submitSalary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payFor) return;
    const amt = Number(payAmount) || 0;
    if (amt <= 0) return toast(t('team.salary'), 'error');
    setSaving(true);
    try {
      await addSalaryPayment(
        shop.id,
        { employee_id: payFor.id, month: payMonth, amount: amt, paid_date: todayISO(), mode: payMode, note: payNote.trim() },
        profile.id
      );
      toast(t('team.salaryPaid'));
      setPayFor(null);
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title={t('team.title')}
        sub={t('team.subtitle')}
        actions={
          <Tabs
            tabs={[
              { id: 'staff' as TabId, label: t('team.tabStaff'), count: profiles.length },
              { id: 'attendance' as TabId, label: t('team.tabAttendance') },
              { id: 'salary' as TabId, label: t('team.tabSalary'), count: salaries.length },
            ]}
            active={tab}
            onChange={setTab}
          />
        }
      />

      {/* ------------------------------ staff ----------------------------- */}
      {tab === 'staff' && (
        <div className="space-y-4">
          {isOwner && (
            <Card className="overflow-hidden">
              <div className="flex flex-col gap-4 bg-gradient-to-r from-indigo-600 to-violet-600 p-5 text-white sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 text-sm font-bold">
                    <KeyRound className="h-4 w-4" />
                    {t('team.inviteTitle')}
                  </p>
                  <p className="mt-1 max-w-xl text-xs leading-relaxed text-white/75">{t('team.inviteDesc')}</p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="rounded-xl bg-white/15 px-4 py-2.5 text-xl font-black tracking-[0.25em] ring-1 ring-white/25 backdrop-blur">
                    {shop.invite_code}
                  </span>
                  <button onClick={copyCode} className="rounded-xl bg-white/15 p-2.5 ring-1 ring-white/25 transition hover:bg-white/25" title={t('common.copy')}>
                    <Copy className="h-4 w-4" />
                  </button>
                  <button onClick={regenCode} className="rounded-xl bg-white/15 p-2.5 ring-1 ring-white/25 transition hover:bg-white/25" title={t('team.regenerate')}>
                    <RefreshCw className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </Card>
          )}

          <Card className="overflow-hidden">
            <div className="border-b border-slate-100 px-4 py-3">
              <p className="text-sm font-bold text-slate-800">
                {t('team.staffDesc', { n: profiles.length, m: profiles.filter((p) => p.is_active).length })}
              </p>
            </div>
            <div className="divide-y divide-slate-50">
              {profiles.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-slate-700 to-slate-900 text-xs font-black text-white">
                    {p.full_name.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="flex items-center gap-2 truncate text-sm font-bold text-slate-800">
                      {p.full_name}
                      {p.id === profile.id && <Badge tone="indigo">{t('team.you')}</Badge>}
                      {!p.is_active && <Badge tone="rose">{t('common.inactive')}</Badge>}
                    </p>
                    <p className="truncate text-xs text-slate-400">{p.email}</p>
                  </div>
                  {isOwner && p.id !== profile.id ? (
                    <div className="flex items-center gap-2">
                      <Select value={p.role} onChange={(e) => changeRole(p, e.target.value as Role)} className="h-9 w-36 text-xs font-bold">
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {t(`role.${r}`)}
                          </option>
                        ))}
                      </Select>
                      <button
                        onClick={() => toggleActive(p)}
                        className={cn(
                          'rounded-xl px-3 py-2 text-xs font-bold transition',
                          p.is_active ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                        )}
                      >
                        {p.is_active ? t('common.active') : t('common.inactive')}
                      </button>
                    </div>
                  ) : (
                    <Badge tone={p.role === 'owner' ? 'amber' : p.role === 'manager' ? 'violet' : p.role === 'cashier' ? 'emerald' : 'sky'}>
                      {t(`role.${p.role}`)}
                    </Badge>
                  )}
                </div>
              ))}
            </div>
          </Card>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {ROLES.map((r) => (
              <Card key={r} className="p-3.5">
                <Badge tone={r === 'owner' ? 'amber' : r === 'manager' ? 'violet' : r === 'cashier' ? 'emerald' : 'sky'}>{t(`role.${r}`)}</Badge>
                <p className="mt-2 text-xs leading-relaxed text-slate-500">{t(`role.${r}Desc`)}</p>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* ---------------------------- attendance -------------------------- */}
      {tab === 'attendance' && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CalendarCheck className="h-5 w-5 text-indigo-600" />
                <h3 className="text-base font-extrabold text-slate-900">{t('team.attendanceFor', { date: fmtDate(attDate, lang) })}</h3>
              </div>
              <div className="flex items-center gap-2">
                <Input type="date" value={attDate} onChange={(e) => setAttDate(e.target.value)} className="h-9 w-40" />
                <Button size="sm" variant="secondary" onClick={markAllPresent}>
                  <Check className="h-3.5 w-3.5" />
                  {t('team.markAllPresent')}
                </Button>
              </div>
            </div>
          </Card>

          <Card className="divide-y divide-slate-50">
            {employees.filter((e) => e.status === 'active').length === 0 && (
              <EmptyState icon={<Users className="h-8 w-8" />} title={t('team.noEmployees')} />
            )}
            {employees
              .filter((e) => e.status === 'active')
              .map((emp) => {
                const cur = attFor(emp.id, attDate)?.status;
                const sum = monthSummary.get(emp.id) || { p: 0, a: 0, h: 0, l: 0 };
                return (
                  <div key={emp.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="min-w-[140px] flex-1">
                      <p className="text-sm font-bold text-slate-800">{emp.name}</p>
                      <p className="text-[11px] text-slate-400">
                        {emp.designation || t(roleKey(emp.role))} · {t('team.thisMonth')}: {t('team.attendanceSummary', { p: sum.p, a: sum.a, h: sum.h, l: sum.l })}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {ATT_STATUSES.map((st) => (
                        <button
                          key={st}
                          onClick={() => setAtt(emp.id, st)}
                          className={cn(
                            'rounded-xl px-3 py-1.5 text-xs font-bold transition',
                            cur === st
                              ? st === 'present'
                                ? 'bg-emerald-600 text-white shadow-sm'
                                : st === 'absent'
                                ? 'bg-rose-600 text-white shadow-sm'
                                : st === 'half_day'
                                ? 'bg-amber-500 text-white shadow-sm'
                                : 'bg-sky-600 text-white shadow-sm'
                              : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                          )}
                        >
                          {t(attKey(st))}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
          </Card>
        </div>
      )}

      {/* ----------------------------- salary ----------------------------- */}
      {tab === 'salary' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold text-slate-500">{t('team.salary')}</p>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => {
                setEForm(emptyEmp);
                setEmpModal(true);
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              {t('team.addEmployee')}
            </Button>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {employees.map((emp) => {
              const last = lastPaid.get(emp.id);
              return (
                <Card key={emp.id} className="p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-800">{emp.name}</p>
                      <p className="text-xs text-slate-400">
                        {emp.designation || t(roleKey(emp.role))} · {inr(emp.salary)}/mo
                      </p>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {t('team.lastSalary')}: {last ? `${last.month} · ${inr(last.amount)}` : t('team.neverPaid')}
                      </p>
                      {(emp.upi_id || emp.upi_qr) && (
                        <p className="mt-0.5 truncate text-[11px] font-semibold text-emerald-600">{emp.upi_id || t('upi.qr')}</p>
                      )}
                    </div>
                    <div className="flex shrink-0 flex-col gap-1.5">
                      <Button
                        size="sm"
                        onClick={() => {
                          setPayFor(emp);
                          setPayMonth(monthKey());
                          setPayAmount(String(emp.salary));
                          setPayMode('cash');
                          setPayNote('');
                        }}
                      >
                        <Wallet className="h-3.5 w-3.5" />
                        {t('team.paySalary')}
                      </Button>
                      <div className="flex justify-end gap-1">
                        <button
                          onClick={() => {
                            setEForm({
                              id: emp.id,
                              name: emp.name,
                              phone: emp.phone || '',
                              role: emp.role,
                              designation: emp.designation || '',
                              salary: String(emp.salary),
                              join_date: String(emp.join_date).slice(0, 10),
                              status: emp.status,
                              upi_id: emp.upi_id || '',
                              upi_qr: emp.upi_qr || '',
                            });
                            setEmpModal(true);
                          }}
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button onClick={() => removeEmp(emp)} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600">
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </Card>
              );
            })}
            {employees.length === 0 && (
              <Card className="md:col-span-2">
                <EmptyState icon={<Users className="h-8 w-8" />} title={t('team.noEmployees')} />
              </Card>
            )}
          </div>

          <Card className="overflow-hidden">
            <div className="border-b border-slate-100 px-4 py-3">
              <p className="text-sm font-bold text-slate-800">{t('team.tabSalary')}</p>
            </div>
            {salaries.length === 0 ? (
              <EmptyState icon={<Wallet className="h-8 w-8" />} title={t('team.noSalary')} />
            ) : (
              <div className="divide-y divide-slate-50">
                {salaries.slice(0, 20).map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-slate-700">{s.employee?.name || '—'}</p>
                      <p className="text-[11px] text-slate-400">
                        {s.month} · {fmtDate(s.paid_date, lang)} · {s.mode.toUpperCase()}
                      </p>
                    </div>
                    <span className="text-sm font-extrabold text-emerald-600">{inr(s.amount)}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}

      {/* --------------------------- employee modal ----------------------- */}
      <Modal
        open={empModal}
        onClose={() => setEmpModal(false)}
        title={eForm.id ? t('team.editEmployee') : t('team.addEmployee')}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEmpModal(false)}>{t('common.cancel')}</Button>
            <Button form="emp-form" type="submit" loading={saving}>{t('common.save')}</Button>
          </>
        }
      >
        <form id="emp-form" onSubmit={saveEmpForm} className="grid gap-3.5 sm:grid-cols-2">
          <Field label={t('common.name')} required className="sm:col-span-2">
            <Input value={eForm.name} onChange={(e) => setEForm({ ...eForm, name: e.target.value })} placeholder="Raju Kumar" />
          </Field>
          <Field label={t('common.phone')}>
            <Input value={eForm.phone} onChange={(e) => setEForm({ ...eForm, phone: e.target.value })} />
          </Field>
          <Field label={t('common.role')}>
            <Select value={eForm.role} onChange={(e) => setEForm({ ...eForm, role: e.target.value })}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {t(`role.${r}`)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('team.designation')}>
            <Input value={eForm.designation} onChange={(e) => setEForm({ ...eForm, designation: e.target.value })} placeholder="Sales Helper" />
          </Field>
          <Field label={t('team.salary')}>
            <Input type="number" min={0} value={eForm.salary} onChange={(e) => setEForm({ ...eForm, salary: e.target.value })} placeholder="12000" />
          </Field>
          <Field label={t('upi.id')} hint={t('upi.idHint')} className="sm:col-span-2">
            <Input value={eForm.upi_id} onChange={(e) => setEForm({ ...eForm, upi_id: e.target.value })} placeholder="raju@okaxis" />
          </Field>
          <Field label={t('upi.qr')} hint={t('upi.qrHint')} className="sm:col-span-2">
            <QrUpload value={eForm.upi_qr} onChange={(v) => setEForm({ ...eForm, upi_qr: v })} />
          </Field>
          <Field label={t('team.joinDate')}>
            <Input type="date" value={eForm.join_date} onChange={(e) => setEForm({ ...eForm, join_date: e.target.value })} />
          </Field>
          <Field label={t('common.status')}>
            <Select value={eForm.status} onChange={(e) => setEForm({ ...eForm, status: e.target.value as 'active' | 'inactive' })}>
              <option value="active">{t('common.active')}</option>
              <option value="inactive">{t('common.inactive')}</option>
            </Select>
          </Field>
        </form>
      </Modal>

      {/* ---------------------------- salary modal ------------------------ */}
      <Modal
        open={!!payFor}
        onClose={() => setPayFor(null)}
        title={t('team.salaryTitle', { name: payFor?.name || '' })}
        sub={payFor ? `${t('team.salary')}: ${inr(payFor.salary)}` : ''}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPayFor(null)}>{t('common.cancel')}</Button>
            <Button form="salary-form" type="submit" loading={saving}>{t('common.save')}</Button>
          </>
        }
      >
        <form id="salary-form" onSubmit={submitSalary} className="space-y-3.5">
          <Field label={t('team.month')} required>
            <Input value={payMonth} onChange={(e) => setPayMonth(e.target.value)} placeholder="2027-01" />
          </Field>
          <Field label={t('common.amount')} required>
            <Input type="number" min={0} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="text-lg font-extrabold" />
          </Field>
          <Field label={t('pos.paymentMode')}>
            <div className="grid grid-cols-3 gap-1.5">
              {(['cash', 'upi', 'card'] as const).map((m) => (
                <button
                  type="button"
                  key={m}
                  onClick={() => setPayMode(m)}
                  className={cn(
                    'rounded-xl px-2 py-2 text-xs font-bold transition',
                    payMode === m ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'
                  )}
                >
                  {t(`sales.mode.${m}`)}
                </button>
              ))}
            </div>
          </Field>
          {payMode === 'upi' && payFor ? (
            <UpiPay upiId={payFor.upi_id} upiQr={payFor.upi_qr} name={payFor.name} amount={Number(payAmount) || 0} />
          ) : (
            <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-400">{t('upi.onlyUpi')}</p>
          )}
          <Field label={t('common.notes')}>
            <Input value={payNote} onChange={(e) => setPayNote(e.target.value)} />
          </Field>
        </form>
      </Modal>

      {!can('team') && (
        <Card className="p-4 text-sm text-slate-500">
          <BadgeCheck className="mr-2 inline h-4 w-4 text-slate-400" />
          {t('team.workerNote')}
        </Card>
      )}
    </div>
  );
}