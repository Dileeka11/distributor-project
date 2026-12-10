import { useEffect, useState } from 'react';
import { Plus, Edit2, Trash2, Users } from 'lucide-react';
import { http, apiErrorMessage } from '@/lib/http';
import { fmt0 } from '@/lib/format';
import { toast, confirmDelete } from '@/lib/toast';
import { PageHead } from '@/components/PageHead';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { Empty, Avatar, Pagination } from '@/components/ui/Common';
import { usePagination } from '@/lib/usePagination';
import { SearchSelect } from '@/components/ui/SearchSelect';
import { Select } from '@/components/ui/Field';
import { CustomerModal } from '@/components/CustomerModal';
import type { Customer, CustomerType } from '@/types';

export default function CustomersPage() {
  const [rows, setRows] = useState<Customer[]>([]);
  const [types, setTypes] = useState<CustomerType[]>([]);
  const [customerId, setCustomerId] = useState<number | ''>('');
  const [typeFilter, setTypeFilter] = useState<string>('All');
  const [editing, setEditing] = useState<Customer | 'new' | null>(null);

  const load = () => http.get('/api/customers', { params: { type: typeFilter === 'All' ? undefined : typeFilter } }).then((r) => setRows(r.data.data));
  const loadTypes = () => http.get('/api/customer-types').then((r) => setTypes(r.data.data));

  useEffect(() => { void loadTypes(); }, []);
  useEffect(() => { void load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [typeFilter]);

  const filtered = customerId === '' ? rows : rows.filter((c) => Number(c.id) === customerId);
  const pager = usePagination(filtered, `${typeFilter}|${customerId}`);
  const totalOutstanding = rows.reduce((s, c) => s + Number(c.credit_limit) + Number(c.balance), 0);
  const totalCredit = rows.reduce((s, c) => s + Number(c.credit_available ?? 0), 0);

  return (
    <div className="fade-in">
      <PageHead
        title="Customer Master"
        sub={`${rows.length} customers · Rs ${fmt0(totalOutstanding)} total outstanding${totalCredit > 0 ? ` · Rs ${fmt0(totalCredit)} payable to customers` : ''}.`}
        actions={<Button variant="primary" icon={<Plus size={16} />} onClick={() => setEditing('new')}>Add Customer</Button>}
      />
      <div className="flex items-center gap-2.5 mb-4 flex-wrap">
        <Select value={typeFilter} onChange={(e) => { setTypeFilter(e.target.value); setCustomerId(''); }} style={{ width: 200, height: 40 }}>
          <option value="All">All types</option>
          {types.map((t) => <option key={t.id} value={t.name}>{t.name}</option>)}
        </Select>
        <SearchSelect items={rows} value={customerId} onChange={setCustomerId} allLabel="All customers" placeholder="Search name, code or mobile…" width={300} subtitle={(c) => `${c.code}${c.phone ? ` · ${c.phone}` : ''}`} />
      </div>

      <div className="card overflow-hidden">
        <table className="tbl">
          <thead><tr><th>Code</th><th>Customer</th><th>Contact</th><th>City</th><th>Type</th><th>Paid / Outstanding</th><th className="num">Outstanding</th><th className="num" title="Customer credit we owe them — returns and overpayments kept as credit. Comes off their next invoice.">Payable (credit)</th><th></th></tr></thead>
          <tbody>
            {pager.slice.map((c) => {
              const bal = Number(c.balance), lim = Number(c.credit_limit);
              const paid = Number(c.paid_total ?? 0);
              const outstanding = lim + bal;
              const credit = Number(c.credit_available ?? 0);
              const payPct = paid + outstanding > 0 ? Math.min(100, (paid / (paid + outstanding)) * 100) : 0;
              return (
                <tr key={c.id}>
                  <td className="mono font-semibold">{c.code}</td>
                  <td>
                    <div className="flex items-center gap-3">
                      <Avatar name={c.name} />
                      <div>
                        <div className="font-semibold">{c.name}</div>
                        <div className="text-[12px]" style={{ color: 'var(--text-muted)' }}>{c.address}</div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="font-medium">{c.contact}</div>
                    <div className="text-[12px] mono" style={{ color: 'var(--text-muted)' }}>{c.phone}</div>
                  </td>
                  <td>{c.city || <span style={{ color: 'var(--text-faint)' }}>—</span>}</td>
                  <td><Badge kind="gray">{c.type}</Badge></td>
                  <td style={{ minWidth: 160 }}>
                    <div className="flex justify-between text-[11.5px] mb-1.5">
                      <span className="mono" style={{ color: 'var(--green)' }}>{fmt0(paid)}</span>
                      <span className="mono" style={{ color: 'var(--text-muted)' }}>{fmt0(outstanding)}</span>
                    </div>
                    <div className="bar"><span style={{ width: `${payPct}%`, background: 'var(--green)' }} /></div>
                  </td>
                  <td className="num">
                    <span className="money font-bold" style={{ color: outstanding > 0 ? 'var(--accent)' : 'var(--text-faint)' }}>
                      {outstanding > 0 ? fmt0(outstanding) : '—'}
                    </span>
                  </td>
                  <td className="num">
                    <span className="money font-bold" style={{ color: credit > 0 ? 'var(--green)' : 'var(--text-faint)' }}>
                      {credit > 0 ? fmt0(credit) : '—'}
                    </span>
                  </td>
                  <td className="num">
                    <div className="flex gap-1.5 justify-end">
                      <Button variant="subtle" size="sm" icon={<Edit2 size={14} />} onClick={() => setEditing(c)} />
                      <Button variant="subtle" size="sm" icon={<Trash2 size={14} />} onClick={async () => {
                        if (!(await confirmDelete({ title: 'Delete customer?', html: `Remove <b>${c.name}</b>?` }))) return;
                        try { await http.delete(`/api/customers/${c.id}`); toast('Customer deleted'); void load(); }
                        catch (e) { toast(apiErrorMessage(e), 'err'); }
                      }} />
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {filtered.length === 0 && <Empty icon={<Users size={40} />} title="No customers found" />}
        {filtered.length > 0 && <Pagination {...pager.props} />}
      </div>

      {editing && (
        <CustomerModal
          rec={editing === 'new' ? null : editing}
          customers={rows}
          types={types}
          onTypesChanged={loadTypes}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); void load(); }}
        />
      )}
    </div>
  );
}
