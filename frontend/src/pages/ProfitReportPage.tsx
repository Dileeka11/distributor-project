import { useEffect, useMemo, useState } from 'react';
import { TrendingUp, TrendingDown, ShoppingCart, Undo2, Wallet, Percent, FileText, Receipt } from 'lucide-react';
import { http } from '@/lib/http';
import { fmt, fmt0, compact } from '@/lib/format';
import { PageHead } from '@/components/PageHead';
import { Segmented, Stat, Empty } from '@/components/ui/Common';
import { Input } from '@/components/ui/Field';

type Period = 'daily' | 'monthly' | 'yearly';

interface Bucket {
  key: string;
  label: string;
  invoices: number;
  sales: number;
  cost: number;
  returns: number;
  return_cost: number;
  salaries: number;
  expenses: number;
  net_sales: number;
  net_cost: number;
  gross_profit: number;
  net_profit: number;
  margin: number;
}

interface ItemRow {
  item_id: number; code: string | null; name: string;
  qty: number; sales: number; cost: number; profit: number; margin: number;
}

interface ProfitPayload {
  period: Period; from: string; to: string;
  rows: Bucket[];
  summary: Omit<Bucket, 'key' | 'label'>;
  items: ItemRow[];
  expense_categories: ExpenseCategoryRow[];
}

interface ExpenseCategoryRow { category_id: number; name: string; count: number; amount: number; }

const thisMonth = () => new Date().toISOString().slice(0, 7);
const thisYear = () => String(new Date().getFullYear());

const profitColor = (v: number) => (v > 0 ? 'var(--green)' : v < 0 ? 'var(--red)' : 'var(--text-faint)');

export default function ProfitReportPage() {
  const [period, setPeriod] = useState<Period>('daily');
  const [month, setMonth] = useState(thisMonth());
  const [year, setYear] = useState(thisYear());
  const [data, setData] = useState<ProfitPayload | null>(null);
  const [loadedKey, setLoadedKey] = useState('');
  const [error, setError] = useState('');
  const [hideEmpty, setHideEmpty] = useState(true);

  useEffect(() => {
    const params: Record<string, string> = { period };
    if (period === 'daily') params.month = month;
    if (period === 'monthly') params.year = year;
    const key = `${period}|${month}|${year}`;
    let live = true;
    http.get<ProfitPayload>('/api/reports/profit', { params })
      .then((r) => { if (live) { setData(r.data); setError(''); } })
      .catch((e) => { if (live) setError(e?.response?.data?.message ?? 'Could not load the profit report.'); })
      .finally(() => { if (live) setLoadedKey(key); });
    return () => { live = false; };
  }, [period, month, year]);
  const loading = loadedKey !== `${period}|${month}|${year}`;

  const rows = useMemo(() => {
    const all = data?.rows ?? [];
    return hideEmpty ? all.filter((r) => r.invoices || r.returns || r.salaries || r.expenses) : all;
  }, [data, hideEmpty]);

  const s = data?.summary;
  const showSalaries = period !== 'daily';
  const rowNetTotal = s ? (showSalaries ? s.net_profit : s.net_profit + s.salaries) : 0;
  const years = useMemo(() => {
    const now = new Date().getFullYear();
    return Array.from({ length: 8 }, (_, i) => String(now - i));
  }, []);

  const periodLabel = period === 'daily'
    ? new Date(`${month}-01T00:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    : period === 'monthly' ? year : 'All years';

  return (
    <div className="fade-in">
      <PageHead title="Profit Report" sub="Net sales less cost of goods sold, after returns, then salaries and expenses — by day, month or year." />

      <div className="card p-4 mb-5">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <div className="text-[12px] font-semibold mb-1.5" style={{ color: 'var(--text-muted)' }}>View</div>
            <Segmented<Period>
              accent
              value={period}
              onChange={setPeriod}
              options={[{ value: 'daily', label: 'Daily' }, { value: 'monthly', label: 'Monthly' }, { value: 'yearly', label: 'Yearly' }]}
            />
          </div>
          {period === 'daily' && (
            <div>
              <div className="text-[12px] font-semibold mb-1.5" style={{ color: 'var(--text-muted)' }}>Month</div>
              <Input type="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} style={{ height: 38, width: 170 }} />
            </div>
          )}
          {period === 'monthly' && (
            <div>
              <div className="text-[12px] font-semibold mb-1.5" style={{ color: 'var(--text-muted)' }}>Year</div>
              <select className="input" value={year} onChange={(e) => setYear(e.target.value)} style={{ height: 38, width: 120 }}>
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
          )}
          {period !== 'yearly' && (
            <label className="flex items-center gap-2 text-[12.5px] ml-auto" style={{ color: 'var(--text-muted)' }}>
              <input type="checkbox" checked={hideEmpty} onChange={(e) => setHideEmpty(e.target.checked)} />
              Hide {period === 'daily' ? 'days' : 'months'} with no activity
            </label>
          )}
        </div>
      </div>

      {error && <div className="card p-4 mb-5" style={{ color: 'var(--red)' }}>{error}</div>}

      {s && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4 mb-5">
            <Stat label="Net Sales" cur="Rs" value={compact(s.net_sales)} icon={<ShoppingCart size={18} />} tint="blue"
              foot={`${fmt0(s.invoices)} invoices · after discounts & returns`} />
            <Stat label="Cost of Sales" cur="Rs" value={compact(s.net_cost)} icon={<Undo2 size={18} />} tint="amber"
              foot={`returns Rs ${compact(s.returns)} credited`} />
            <Stat label="Gross Profit" cur="Rs" value={compact(s.gross_profit)}
              icon={s.gross_profit >= 0 ? <TrendingUp size={18} /> : <TrendingDown size={18} />}
              tint={s.gross_profit >= 0 ? 'green' : 'red'} foot={<span><Percent size={11} className="inline -mt-0.5" /> {fmt(s.margin)} margin</span>} />
            <Stat label="Expenses" cur="Rs" value={compact(s.expenses)} icon={<Receipt size={18} />} tint="red"
              foot={`${data!.expense_categories.length} categories`} />
            <Stat label="Net Profit" cur="Rs" value={compact(s.net_profit)} icon={<Wallet size={18} />}
              tint={s.net_profit >= 0 ? 'accent' : 'red'} foot={`after salaries Rs ${compact(s.salaries)} & expenses Rs ${compact(s.expenses)}`} />
          </div>

          <div className="card p-5 mb-5">
            <div className="flex items-center justify-between mb-4">
              <div className="text-[14.5px] font-bold">Gross profit · {periodLabel}</div>
              {loading && <span className="text-[12px]" style={{ color: 'var(--text-faint)' }}>Loading…</span>}
            </div>
            <ProfitChart rows={data!.rows} />
          </div>

          <div className="card overflow-hidden mb-5">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <div className="flex items-center gap-3">
                <div className="text-[14.5px] font-bold">{period === 'daily' ? 'Daily' : period === 'monthly' ? 'Monthly' : 'Yearly'} breakdown</div>
                <span className="chip">{periodLabel}</span>
              </div>
              <span className="chip">{rows.length} rows</span>
            </div>
            {rows.length === 0 ? (
              <Empty icon={<FileText size={40} />} title="No sales in this period" sub="Pick another month or year." />
            ) : (
              <div style={{ overflow: 'auto' }}>
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{period === 'daily' ? 'Date' : period === 'monthly' ? 'Month' : 'Year'}</th>
                      <th className="num">Invoices</th>
                      <th className="num">Sales</th>
                      <th className="num">Returns</th>
                      <th className="num">Net Sales</th>
                      <th className="num">Cost</th>
                      <th className="num">Gross Profit</th>
                      <th className="num">Margin</th>
                      {showSalaries && <th className="num">Salaries</th>}
                      <th className="num">Expenses</th>
                      <th className="num">Net Profit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.key}>
                        <td className="font-semibold">{r.label}</td>
                        <td className="num mono">{fmt0(r.invoices)}</td>
                        <td className="num money">{fmt(r.sales)}</td>
                        <td className="num money" style={{ color: r.returns ? 'var(--red)' : 'var(--text-faint)' }}>{r.returns ? `−${fmt(r.returns)}` : '—'}</td>
                        <td className="num money">{fmt(r.net_sales)}</td>
                        <td className="num money" style={{ color: 'var(--text-muted)' }}>{fmt(r.net_cost)}</td>
                        <td className="num money font-bold" style={{ color: profitColor(r.gross_profit) }}>{fmt(r.gross_profit)}</td>
                        <td className="num mono text-[12px]" style={{ color: 'var(--text-muted)' }}>{r.net_sales ? `${fmt(r.margin)}%` : '—'}</td>
                        {showSalaries && <td className="num money" style={{ color: 'var(--text-muted)' }}>{r.salaries ? fmt(r.salaries) : '—'}</td>}
                        <td className="num money" style={{ color: r.expenses ? 'var(--red)' : 'var(--text-faint)' }}>{r.expenses ? fmt(r.expenses) : '—'}</td>
                        <td className="num money font-bold" style={{ color: profitColor(r.net_profit) }}>{fmt(r.net_profit)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-surface-2">
                      <td className="font-bold" style={{ padding: '13px 18px' }}>Total</td>
                      <td className="num mono font-bold" style={{ padding: '13px 18px' }}>{fmt0(s.invoices)}</td>
                      <td className="num money font-bold" style={{ padding: '13px 18px' }}>{fmt(s.sales)}</td>
                      <td className="num money font-bold" style={{ padding: '13px 18px', color: 'var(--red)' }}>{s.returns ? `−${fmt(s.returns)}` : '—'}</td>
                      <td className="num money font-bold" style={{ padding: '13px 18px' }}>{fmt(s.net_sales)}</td>
                      <td className="num money font-bold" style={{ padding: '13px 18px' }}>{fmt(s.net_cost)}</td>
                      <td className="num money font-extrabold" style={{ padding: '13px 18px', color: profitColor(s.gross_profit) }}>{fmt(s.gross_profit)}</td>
                      <td className="num mono font-bold" style={{ padding: '13px 18px' }}>{fmt(s.margin)}%</td>
                      {showSalaries && <td className="num money font-bold" style={{ padding: '13px 18px' }}>{fmt(s.salaries)}</td>}
                      <td className="num money font-bold" style={{ padding: '13px 18px', color: 'var(--red)' }}>{fmt(s.expenses)}</td>
                      {/* Daily rows carry no salaries, so their total is before salaries; the note below adds them. */}
                      <td className="num money font-extrabold" style={{ padding: '13px 18px', color: profitColor(rowNetTotal) }}>{fmt(rowNetTotal)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
            {period === 'daily' && s.salaries > 0 && (
              <div className="px-5 py-3 border-t border-border text-[12.5px] bg-surface-2" style={{ color: 'var(--text-muted)' }}>
                Less salaries for this month: <b className="mono">Rs {fmt(s.salaries)}</b> → net profit <b className="mono" style={{ color: profitColor(s.net_profit) }}>Rs {fmt(s.net_profit)}</b>
              </div>
            )}
          </div>

          <div className="card overflow-hidden mb-5">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <div className="flex items-center gap-3">
                <div className="text-[14.5px] font-bold">Expenses by category</div>
                <span className="chip">{periodLabel}</span>
              </div>
              <span className="chip">Rs {fmt(s.expenses)}</span>
            </div>
            {data!.expense_categories.length === 0 ? (
              <Empty icon={<Receipt size={40} />} title="No expenses in this period" />
            ) : (
              <table className="tbl">
                <thead>
                  <tr>
                    <th>Category</th>
                    <th className="num">Records</th>
                    <th className="num">Amount</th>
                    <th style={{ width: '32%' }}>Share</th>
                  </tr>
                </thead>
                <tbody>
                  {data!.expense_categories.map((c) => {
                    const pct = s.expenses ? (c.amount / s.expenses) * 100 : 0;
                    return (
                      <tr key={c.category_id}>
                        <td className="font-medium">{c.name}</td>
                        <td className="num mono">{fmt0(c.count)}</td>
                        <td className="num money font-bold">{fmt(c.amount)}</td>
                        <td>
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 rounded-full" style={{ background: 'var(--surface-2)' }}>
                              <div className="h-2 rounded-full" style={{ width: `${pct}%`, background: 'var(--red)' }} />
                            </div>
                            <span className="mono text-[12px] w-12 text-right" style={{ color: 'var(--text-muted)' }}>{fmt(pct, 1)}%</span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          <div className="card overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border">
              <div className="flex items-center gap-3">
                <div className="text-[14.5px] font-bold">Profit by item</div>
                <span className="chip">{periodLabel}</span>
              </div>
              <span className="chip">{data!.items.length} items</span>
            </div>
            {data!.items.length === 0 ? (
              <Empty icon={<FileText size={40} />} title="No items sold" />
            ) : (
              <div style={{ maxHeight: 460, overflow: 'auto' }}>
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>Code</th>
                      <th>Item</th>
                      <th className="num">Qty</th>
                      <th className="num">Net Sales</th>
                      <th className="num">Cost</th>
                      <th className="num">Profit</th>
                      <th className="num">Margin</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data!.items.map((it) => (
                      <tr key={it.item_id}>
                        <td className="mono text-[12px]" style={{ color: 'var(--text-muted)' }}>{it.code ?? '—'}</td>
                        <td className="font-medium">{it.name}</td>
                        <td className="num mono">{fmt0(it.qty)}</td>
                        <td className="num money">{fmt(it.sales)}</td>
                        <td className="num money" style={{ color: 'var(--text-muted)' }}>{fmt(it.cost)}</td>
                        <td className="num money font-bold" style={{ color: profitColor(it.profit) }}>{fmt(it.profit)}</td>
                        <td className="num mono text-[12px]" style={{ color: 'var(--text-muted)' }}>{it.sales ? `${fmt(it.margin)}%` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {!s && loading && <div style={{ color: 'var(--text-muted)' }}>Loading profit report…</div>}
    </div>
  );
}

/** Gross profit per bucket — green above the zero line, red below. */
function ProfitChart({ rows }: { rows: Bucket[] }) {
  if (!rows.length || rows.every((r) => !r.gross_profit)) {
    return <div className="text-[13px] py-10 text-center" style={{ color: 'var(--text-faint)' }}>No profit recorded in this period.</div>;
  }
  const max = Math.max(...rows.map((r) => r.gross_profit), 0);
  const min = Math.min(...rows.map((r) => r.gross_profit), 0);
  const span = max - min || 1;
  const zero = (max / span) * 100; // y of the zero line, 0–100 from the top
  const barW = 100 / rows.length;
  const H = 180;
  const AX = 48;
  const labelStep = Math.max(1, Math.ceil(rows.length / 12));

  return (
    <div>
      <div className="flex" style={{ height: H }}>
        <div className="relative flex-shrink-0" style={{ width: AX }}>
          <span className="absolute right-2 text-[10px] mono" style={{ top: 0, color: 'var(--text-faint)' }}>{compact(max)}</span>
          {min < 0 && max > 0 && (
            <span className="absolute right-2 text-[10px] mono -translate-y-1/2" style={{ top: `${zero}%`, color: 'var(--text-faint)' }}>0</span>
          )}
          <span className="absolute right-2 bottom-0 text-[10px] mono" style={{ color: 'var(--text-faint)' }}>{compact(min)}</span>
        </div>
        <div className="relative flex-1 min-w-0">
          <div className="absolute left-0 right-0" style={{ top: `${zero}%`, borderTop: '1px solid var(--border-strong)' }} />
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full">
            {rows.map((r, i) => {
              const h = (Math.abs(r.gross_profit) / span) * 100;
              const y = r.gross_profit >= 0 ? zero - h : zero;
              return (
                <g key={r.key}>
                  <title>{`${r.label}\nNet sales Rs ${fmt0(r.net_sales)}\nCost Rs ${fmt0(r.net_cost)}\nGross profit Rs ${fmt0(r.gross_profit)}`}</title>
                  <rect x={i * barW + barW * 0.15} y={y} width={barW * 0.7} height={Math.max(h, 0)} rx="0.6"
                    fill={r.gross_profit >= 0 ? 'var(--green)' : 'var(--red)'} />
                </g>
              );
            })}
          </svg>
        </div>
      </div>
      <div className="flex" style={{ marginLeft: AX }}>
        {rows.map((r, i) => (
          <div key={r.key} className="text-[9.5px] mono text-center" style={{ width: `${barW}%`, color: 'var(--text-faint)', overflow: 'hidden', whiteSpace: 'nowrap' }}>
            {i % labelStep === 0 ? r.label.replace(/^(\w+)\s(\d{2})$/, '$2').replace(/\s\d{4}$/, '') : ''}
          </div>
        ))}
      </div>
    </div>
  );
}
