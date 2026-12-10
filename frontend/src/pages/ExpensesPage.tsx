import { useEffect, useMemo, useState } from 'react';
import { Plus, Edit2, Trash2, Receipt, Tags, Wallet, CalendarRange } from 'lucide-react';
import { http, apiErrorMessage } from '@/lib/http';
import { fmt, prettyDate, todayISO } from '@/lib/format';
import { toast, confirmDelete } from '@/lib/toast';
import { PageHead } from '@/components/PageHead';
import { Button } from '@/components/ui/Button';
import { Empty, Pagination, Segmented, Stat } from '@/components/ui/Common';
import { Field, Input, MoneyInput, Select, Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { usePagination } from '@/lib/usePagination';
import type { Expense, ExpenseCategory, PaymentMethod } from '@/types';

type Tab = 'expenses' | 'categories';

const METHODS: { value: PaymentMethod; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank', label: 'Bank transfer' },
  { value: 'cheque', label: 'Cheque' },
];
const methodLabel = (m: PaymentMethod) => METHODS.find((x) => x.value === m)?.label ?? m;

const monthStart = () => todayISO().slice(0, 8) + '01';

export default function ExpensesPage() {
  const [tab, setTab] = useState<Tab>('expenses');
  const [categories, setCategories] = useState<ExpenseCategory[]>([]);

  const loadCategories = () => http.get('/api/expense-categories').then((r) => setCategories(r.data.data));
  useEffect(() => { void loadCategories(); }, []);

  return (
    <div className="fade-in">
      <div className="mb-4">
        <Segmented<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'expenses', label: 'Expenses' },
            { value: 'categories', label: `Categories (${categories.length})` },
          ]}
        />
      </div>
      {tab === 'expenses'
        ? <ExpensesTab categories={categories} onGoToCategories={() => setTab('categories')} />
        : <CategoriesTab categories={categories} onChanged={() => { void loadCategories(); }} />}
    </div>
  );
}

// ---- Expenses ---------------------------------------------------------------
function ExpensesTab({ categories, onGoToCategories }: { categories: ExpenseCategory[]; onGoToCategories: () => void }) {
  const [rows, setRows] = useState<Expense[]>([]);
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(todayISO());
  const [categoryId, setCategoryId] = useState<number | ''>('');
  const [editing, setEditing] = useState<Expense | 'new' | null>(null);

  const load = () => http
    .get('/api/expenses', { params: { from: from || undefined, to: to || undefined, category_id: categoryId || undefined } })
    .then((r) => setRows(r.data.data));
  useEffect(() => { void load(); }, [from, to, categoryId]); // eslint-disable-line react-hooks/exhaustive-deps

  const pager = usePagination(rows, `${from}|${to}|${categoryId}`);
  const total = rows.reduce((s, r) => s + Number(r.amount), 0);

  // Spend per category in the selected period, largest first.
  const byCategory = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows) {
      const k = r.category?.name ?? '—';
      m.set(k, (m.get(k) ?? 0) + Number(r.amount));
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);

  const activeCats = categories.filter((c) => c.active);

  const del = async (e: Expense) => {
    if (!(await confirmDelete({ title: 'Delete expense?', html: `Remove this <b>${e.category?.name ?? ''}</b> expense of <b>Rs ${fmt(e.amount)}</b>?` }))) return;
    try { await http.delete(`/api/expenses/${e.id}`); toast('Expense deleted'); void load(); }
    catch (err) { toast(apiErrorMessage(err), 'err'); }
  };

  return (
    <>
      <PageHead
        title="Expenses"
        sub="Record business expenses against a category."
        actions={
          <Button
            variant="primary"
            icon={<Plus size={16} />}
            onClick={() => (activeCats.length ? setEditing('new') : onGoToCategories())}
            title={activeCats.length ? undefined : 'Add an expense category first'}
          >
            Add Expense
          </Button>
        }
      />

      {activeCats.length === 0 && (
        <div className="card p-4 mb-4 text-[13px] flex items-center justify-between gap-3 flex-wrap" style={{ background: 'var(--amber-soft)' }}>
          <span>No expense categories yet. Add a category (e.g. Rent, Fuel, Electricity) before recording expenses.</span>
          <Button size="sm" variant="ghost" icon={<Tags size={14} />} onClick={onGoToCategories}>Add categories</Button>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
        <Stat label="Total expenses" cur="Rs" value={fmt(total)} icon={<Wallet size={17} />} tint="red" foot={`${rows.length} record${rows.length === 1 ? '' : 's'} in period`} />
        <Stat
          label="Top category"
          value={<span className="text-[20px]">{byCategory[0]?.[0] ?? '—'}</span>}
          icon={<Tags size={17} />}
          tint="amber"
          foot={byCategory[0] ? `Rs ${fmt(byCategory[0][1])}` : 'No expenses in period'}
        />
        <Stat
          label="Period"
          value={<span className="text-[16px]">{from ? prettyDate(from) : 'Start'} – {to ? prettyDate(to) : 'Today'}</span>}
          icon={<CalendarRange size={17} />}
          tint="blue"
        />
      </div>

      <div className="flex gap-2.5 mb-4 flex-wrap items-end">
        <Field label="From"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} style={{ width: 160 }} /></Field>
        <Field label="To"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} style={{ width: 160 }} /></Field>
        <Field label="Category">
          <Select value={categoryId === '' ? '' : String(categoryId)} onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : '')} style={{ width: 200 }}>
            <option value="">All categories</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
        </Field>
      </div>

      {byCategory.length > 1 && (
        <div className="flex gap-2 flex-wrap mb-4">
          {byCategory.map(([name, amt]) => (
            <span key={name} className="chip" style={{ height: 28 }}>
              {name} · <span className="mono font-semibold ml-1">Rs {fmt(amt)}</span>
            </span>
          ))}
        </div>
      )}

      <div className="card overflow-hidden">
        <table className="tbl">
          <thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Payment</th><th className="num">Amount</th><th></th></tr></thead>
          <tbody>
            {pager.slice.map((e) => (
              <tr key={e.id}>
                <td className="text-[12.5px] whitespace-nowrap">{prettyDate(e.date)}</td>
                <td className="font-semibold">{e.category?.name ?? '—'}</td>
                <td>
                  <div className="text-[13px]">{e.description || <span style={{ color: 'var(--text-faint)' }}>—</span>}</div>
                  {e.creator && <div className="text-[11.5px]" style={{ color: 'var(--text-faint)' }}>by {e.creator.name}</div>}
                </td>
                <td>
                  <span className="chip" style={{ height: 24 }}>{methodLabel(e.payment_method)}</span>
                  {e.reference && <div className="text-[11.5px] mono mt-0.5" style={{ color: 'var(--text-muted)' }}>{e.reference}</div>}
                </td>
                <td className="num money font-bold">{fmt(e.amount)}</td>
                <td className="num">
                  <div className="flex gap-1.5 justify-end">
                    <Button variant="subtle" size="sm" icon={<Edit2 size={14} />} title="Edit" onClick={() => setEditing(e)} />
                    <Button variant="subtle" size="sm" icon={<Trash2 size={14} />} title="Delete" onClick={() => void del(e)} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <Empty icon={<Receipt size={40} />} title="No expenses in this period" />}
        {rows.length > 0 && <Pagination {...pager.props} />}
      </div>

      {editing && (
        <ExpenseModal
          rec={editing === 'new' ? null : editing}
          categories={categories}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); void load(); }}
        />
      )}
    </>
  );
}

function ExpenseModal({ rec, categories, onClose, onSaved }: {
  rec: Expense | null; categories: ExpenseCategory[]; onClose: () => void; onSaved: () => void;
}) {
  const [date, setDate] = useState(rec?.date ?? todayISO());
  const [categoryId, setCategoryId] = useState<number | ''>(rec ? Number(rec.expense_category_id) : '');
  const [amount, setAmount] = useState(rec ? Number(rec.amount).toFixed(2) : '');
  const [method, setMethod] = useState<PaymentMethod>(rec?.payment_method ?? 'cash');
  const [reference, setReference] = useState(rec?.reference ?? '');
  const [description, setDescription] = useState(rec?.description ?? '');
  const [busy, setBusy] = useState(false);

  // Active categories, plus the record's own one if it has since been switched off.
  const options = categories.filter((c) => c.active || (rec && Number(c.id) === Number(rec.expense_category_id)));
  const valid = !!date && categoryId !== '' && Number(amount) > 0;

  const save = async () => {
    if (!valid) return;
    setBusy(true);
    const body = {
      date, expense_category_id: categoryId, amount: Number(amount), payment_method: method,
      reference: reference.trim() || null, description: description.trim() || null,
    };
    try {
      if (rec) await http.put(`/api/expenses/${rec.id}`, body);
      else await http.post('/api/expenses', body);
      toast(rec ? 'Expense updated' : 'Expense added');
      onSaved();
    } catch (e) { toast(apiErrorMessage(e), 'err'); }
    finally { setBusy(false); }
  };

  return (
    <Modal
      title={rec ? 'Edit Expense' : 'Add Expense'}
      onClose={onClose}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!valid || busy} onClick={save}>{rec ? 'Save changes' : 'Add expense'}</Button>
      </>}
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label="Date" req><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Category" req>
          <Select value={categoryId === '' ? '' : String(categoryId)} onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : '')}>
            <option value="">Select category…</option>
            {options.map((c) => <option key={c.id} value={c.id}>{c.name}{c.active ? '' : ' (off)'}</option>)}
          </Select>
        </Field>
        <Field label="Amount (Rs)" req><MoneyInput value={amount} onChange={setAmount} className="text-right" /></Field>
        <Field label="Paid by" req>
          <Select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
            {METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </Select>
        </Field>
        <Field label="Reference" hint="Bill, cheque or transfer number (optional)" full>
          <Input value={reference} onChange={(e) => setReference(e.target.value)} maxLength={120} />
        </Field>
        <Field label="Description" full>
          <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} placeholder="What was this expense for?" />
        </Field>
      </div>
    </Modal>
  );
}

// ---- Categories -------------------------------------------------------------
function CategoriesTab({ categories, onChanged }: { categories: ExpenseCategory[]; onChanged: () => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<ExpenseCategory | null>(null);

  const add = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await http.post('/api/expense-categories', { name: name.trim(), description: description.trim() || null, active: true });
      toast('Category added'); setName(''); setDescription(''); onChanged();
    } catch (e) { toast(apiErrorMessage(e), 'err'); }
    finally { setBusy(false); }
  };
  const save = async (c: ExpenseCategory, patch: Partial<ExpenseCategory>) => {
    try {
      await http.put(`/api/expense-categories/${c.id}`, { name: c.name, description: c.description, active: c.active, ...patch });
      onChanged();
      return true;
    } catch (e) { toast(apiErrorMessage(e), 'err'); return false; }
  };
  const del = async (c: ExpenseCategory) => {
    if (!(await confirmDelete({ title: 'Delete category?', html: `Remove <b>${c.name}</b>?` }))) return;
    try { await http.delete(`/api/expense-categories/${c.id}`); toast('Category deleted'); onChanged(); }
    catch (e) { toast(apiErrorMessage(e), 'err'); }
  };

  return (
    <>
      <PageHead title="Expense Categories" sub="Group expenses — e.g. Rent, Fuel, Electricity, Vehicle repairs." />
      <div className="card p-4 mb-4">
        <div className="flex gap-2.5 items-end flex-wrap">
          <Field label="New category" req>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Fuel" maxLength={120} style={{ width: 220 }}
              onKeyDown={(e) => { if (e.key === 'Enter') void add(); }} />
          </Field>
          <div className="flex-1 min-w-[220px]">
            <Field label="Description">
              <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional" maxLength={500}
                onKeyDown={(e) => { if (e.key === 'Enter') void add(); }} />
            </Field>
          </div>
          <Button variant="primary" icon={<Plus size={15} />} disabled={!name.trim() || busy} onClick={add}>Add category</Button>
        </div>
      </div>

      <div className="card overflow-hidden">
        <table className="tbl">
          <thead><tr><th>Category</th><th>Description</th><th className="num">Expenses</th><th className="num">Total spent</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {categories.map((c) => (
              <tr key={c.id}>
                <td className="font-semibold">{c.name}</td>
                <td className="text-[13px]" style={{ color: 'var(--text-muted)' }}>{c.description || '—'}</td>
                <td className="num mono">{c.expenses_count ?? 0}</td>
                <td className="num money">{fmt(c.expenses_sum_amount ?? 0)}</td>
                <td>
                  <button type="button" onClick={() => void save(c, { active: !c.active })} className="chip"
                    title={c.active ? 'Switch off — hides it when adding new expenses' : 'Switch on'}
                    style={{ background: c.active ? 'var(--green-soft)' : 'var(--surface-2)', color: c.active ? 'var(--green)' : 'var(--text-muted)' }}>
                    {c.active ? 'Active' : 'Off'}
                  </button>
                </td>
                <td className="num">
                  <div className="flex gap-1.5 justify-end">
                    <Button variant="subtle" size="sm" icon={<Edit2 size={14} />} title="Edit" onClick={() => setEditing(c)} />
                    <Button variant="subtle" size="sm" icon={<Trash2 size={14} />} title="Delete" onClick={() => void del(c)} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {categories.length === 0 && <Empty icon={<Tags size={40} />} title="No categories yet" sub="Add one above to start recording expenses." />}
      </div>

      {editing && <CategoryModal cat={editing} onClose={() => setEditing(null)} onSave={async (patch) => { if (await save(editing, patch)) { toast('Category updated'); setEditing(null); } }} />}
    </>
  );
}

function CategoryModal({ cat, onClose, onSave }: {
  cat: ExpenseCategory; onClose: () => void; onSave: (patch: Partial<ExpenseCategory>) => Promise<void>;
}) {
  const [name, setName] = useState(cat.name);
  const [description, setDescription] = useState(cat.description ?? '');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    await onSave({ name: name.trim(), description: description.trim() || null });
    setBusy(false);
  };

  return (
    <Modal
      title="Edit Category"
      onClose={onClose}
      footer={<>
        <Button variant="ghost" onClick={onClose}>Cancel</Button>
        <Button variant="primary" disabled={!name.trim() || busy} onClick={submit}>Save changes</Button>
      </>}
    >
      <div className="flex flex-col gap-4">
        <Field label="Name" req><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} /></Field>
        <Field label="Description"><Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} /></Field>
      </div>
    </Modal>
  );
}
