<?php

namespace App\Http\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Profit report, bucketed by day (one month), month (one year) or year (all
 * years on record).
 *
 *   Net sales     = invoice subtotal − bill discounts (tax is not income)
 *   Cost of sales = qty × the cost lot each line was sold from; old stock
 *                   costs its price less the item's old-stock discount
 *   Returns       = goods handed back, at the credit given and the cost
 *                   that comes back into stock, on the return's date
 *   Gross profit  = (net sales − returns) − (cost of sales − returned cost)
 *   Net profit    = gross profit − salaries (payroll gross pay)
 *                   − expenses (recorded on the Expenses page, by date)
 *
 * Cancelled invoices are void and left out everywhere.
 */
class ProfitReportController extends Controller
{
    /** Same cost basis the sales-return stock pool uses. */
    private const COST_SQL = 'COALESCE(item_batches.unit_cost, items.distributor_price * (1 - COALESCE(items.opening_discount, 0) / 100), 0)';

    public function index(Request $request): JsonResponse
    {
        abort_unless(optional($request->user())->can_use('profit'), 403, 'You do not have access to the profit report.');

        $period = (string) $request->input('period', 'daily');
        if (! in_array($period, ['daily', 'monthly', 'yearly'], true)) {
            $period = 'daily';
        }

        [$start, $end, $keys] = $this->range($period, $request);
        $from = $start->toDateString();
        $to = $end->toDateString();
        $keyLen = $period === 'daily' ? 10 : ($period === 'monthly' ? 7 : 4);

        $buckets = [];
        foreach ($keys as $key => $label) {
            $buckets[$key] = [
                'key' => $key, 'label' => $label, 'invoices' => 0,
                'sales' => 0.0, 'cost' => 0.0, 'returns' => 0.0, 'return_cost' => 0.0, 'salaries' => 0.0,
                'expenses' => 0.0,
            ];
        }
        $add = function (string $date, string $field, float $v) use (&$buckets, $keyLen) {
            $k = substr($date, 0, $keyLen);
            if (isset($buckets[$k])) {
                $buckets[$k][$field] += $v;
            }
        };

        // Net sales per day.
        $sales = DB::table('invoices')
            ->whereNull('cancelled_at')
            ->whereBetween('date', [$from, $to])
            ->selectRaw('date AS d, COUNT(*) AS n, SUM(subtotal - discount_amount) AS v')
            ->groupBy('date')->get();
        foreach ($sales as $r) {
            $add((string) $r->d, 'sales', (float) $r->v);
            $add((string) $r->d, 'invoices', (float) $r->n);
        }

        // Cost of the goods that went out.
        $cost = DB::table('invoice_lines')
            ->join('invoices', 'invoices.id', '=', 'invoice_lines.invoice_id')
            ->leftJoin('item_batches', 'item_batches.id', '=', 'invoice_lines.batch_id')
            ->leftJoin('items', 'items.id', '=', 'invoice_lines.item_id')
            ->whereNull('invoices.cancelled_at')
            ->whereBetween('invoices.date', [$from, $to])
            ->selectRaw('invoices.date AS d, SUM(invoice_lines.qty * ' . self::COST_SQL . ') AS v')
            ->groupBy('invoices.date')->get();
        foreach ($cost as $r) {
            $add((string) $r->d, 'cost', (float) $r->v);
        }

        // Returns: the credit given back, and the cost that came back with the goods.
        $returns = DB::table('sales_returns')
            ->whereBetween('date', [$from, $to])
            ->selectRaw('date AS d, SUM(total) AS v')
            ->groupBy('date')->get();
        foreach ($returns as $r) {
            $add((string) $r->d, 'returns', (float) $r->v);
        }

        $returnCost = DB::table('sales_return_lines')
            ->join('sales_returns', 'sales_returns.id', '=', 'sales_return_lines.sales_return_id')
            ->leftJoin('item_batches', 'item_batches.id', '=', 'sales_return_lines.batch_id')
            ->leftJoin('items', 'items.id', '=', 'sales_return_lines.item_id')
            ->whereBetween('sales_returns.date', [$from, $to])
            ->selectRaw('sales_returns.date AS d, SUM(sales_return_lines.qty * ' . self::COST_SQL . ') AS v')
            ->groupBy('sales_returns.date')->get();
        foreach ($returnCost as $r) {
            $add((string) $r->d, 'return_cost', (float) $r->v);
        }

        // Salaries are monthly, so they only sit on monthly / yearly rows; a
        // daily view shows the month's total in the summary instead.
        $payroll = DB::table('payrolls')
            ->where(function ($w) use ($start, $end) {
                $w->whereRaw('(year * 100 + month) BETWEEN ? AND ?', [
                    (int) $start->format('Ym'), (int) $end->format('Ym'),
                ]);
            })
            ->selectRaw('year, month, SUM(gross_pay) AS v')
            ->groupBy('year', 'month')->get();
        $salaryTotal = 0.0;
        foreach ($payroll as $r) {
            $salaryTotal += (float) $r->v;
            if ($period !== 'daily') {
                $add(sprintf('%04d-%02d-01', (int) $r->year, (int) $r->month), 'salaries', (float) $r->v);
            }
        }

        // Expenses are dated, so they land on daily rows too.
        $expenses = DB::table('expenses')
            ->whereBetween('date', [$from, $to])
            ->selectRaw('date AS d, SUM(amount) AS v')
            ->groupBy('date')->get();
        foreach ($expenses as $r) {
            $add((string) $r->d, 'expenses', (float) $r->v);
        }

        $rows = array_map(fn ($b) => $this->finish($b), array_values($buckets));

        $sum = function (string $f) use ($rows) {
            return round(array_sum(array_column($rows, $f)), 2);
        };
        $summary = $this->finish([
            'invoices' => $sum('invoices'),
            'sales' => $sum('sales'),
            'cost' => $sum('cost'),
            'returns' => $sum('returns'),
            'return_cost' => $sum('return_cost'),
            'salaries' => round($salaryTotal, 2),
            'expenses' => $sum('expenses'),
        ]);

        return response()->json([
            'period' => $period,
            'from' => $from,
            'to' => $to,
            'rows' => $rows,
            'summary' => $summary,
            'items' => $this->byItem($from, $to),
            'expense_categories' => $this->byExpenseCategory($from, $to),
        ]);
    }

    /** Fill in the derived figures for a bucket. */
    private function finish(array $b): array
    {
        $netSales = $b['sales'] - $b['returns'];
        $netCost = $b['cost'] - $b['return_cost'];
        $gross = $netSales - $netCost;

        return array_merge($b, [
            'invoices' => (int) $b['invoices'],
            'sales' => round($b['sales'], 2),
            'cost' => round($b['cost'], 2),
            'returns' => round($b['returns'], 2),
            'return_cost' => round($b['return_cost'], 2),
            'salaries' => round($b['salaries'], 2),
            'expenses' => round($b['expenses'], 2),
            'net_sales' => round($netSales, 2),
            'net_cost' => round($netCost, 2),
            'gross_profit' => round($gross, 2),
            'net_profit' => round($gross - $b['salaries'] - $b['expenses'], 2),
            'margin' => $netSales > 0 ? round($gross / $netSales * 100, 2) : 0.0,
        ]);
    }

    /**
     * Date window and the bucket keys (key => label) for the period.
     *
     * @return array{0: Carbon, 1: Carbon, 2: array<string, string>}
     */
    private function range(string $period, Request $request): array
    {
        $keys = [];

        if ($period === 'yearly') {
            $first = collect([
                DB::table('invoices')->whereNull('cancelled_at')->min('date'),
                DB::table('expenses')->min('date'),
            ])->filter()->min();
            $y0 = $first ? (int) substr((string) $first, 0, 4) : (int) date('Y');
            $y1 = max($y0, (int) date('Y'));
            for ($y = $y0; $y <= $y1; $y++) {
                $keys[(string) $y] = (string) $y;
            }

            return [Carbon::create($y0, 1, 1)->startOfDay(), Carbon::create($y1, 12, 31)->startOfDay(), $keys];
        }

        if ($period === 'monthly') {
            $year = (int) $request->input('year', date('Y'));
            if ($year < 2000 || $year > 2100) {
                $year = (int) date('Y');
            }
            $start = Carbon::create($year, 1, 1)->startOfDay();
            for ($m = 0; $m < 12; $m++) {
                $d = $start->copy()->addMonths($m);
                $keys[$d->format('Y-m')] = $d->format('M Y');
            }

            return [$start, $start->copy()->endOfYear()->startOfDay(), $keys];
        }

        try {
            $start = Carbon::createFromFormat('Y-m-d', $request->input('month', '') . '-01')->startOfDay();
        } catch (\Throwable $e) {
            $start = Carbon::today()->startOfMonth();
        }
        $days = (int) $start->daysInMonth;
        for ($i = 0; $i < $days; $i++) {
            $d = $start->copy()->addDays($i);
            $keys[$d->toDateString()] = $d->format('M d');
        }

        return [$start, $start->copy()->endOfMonth()->startOfDay(), $keys];
    }

    /** Expenses per category across the whole window, largest first. */
    private function byExpenseCategory(string $from, string $to): array
    {
        return DB::table('expenses')
            ->join('expense_categories', 'expense_categories.id', '=', 'expenses.expense_category_id')
            ->whereBetween('expenses.date', [$from, $to])
            ->selectRaw('expense_categories.id AS id, MAX(expense_categories.name) AS name,
                COUNT(*) AS n, SUM(expenses.amount) AS v')
            ->groupBy('expense_categories.id')
            ->orderByDesc('v')
            ->get()
            ->map(fn ($r) => [
                'category_id' => (int) $r->id,
                'name' => $r->name,
                'count' => (int) $r->n,
                'amount' => round((float) $r->v, 2),
            ])
            ->all();
    }

    /** Profit per item across the whole window, best first. */
    private function byItem(string $from, string $to): array
    {
        // A line's share of the bill discount, so item sales add up to net sales.
        $sold = DB::table('invoice_lines')
            ->join('invoices', 'invoices.id', '=', 'invoice_lines.invoice_id')
            ->leftJoin('item_batches', 'item_batches.id', '=', 'invoice_lines.batch_id')
            ->leftJoin('items', 'items.id', '=', 'invoice_lines.item_id')
            ->whereNull('invoices.cancelled_at')
            ->whereBetween('invoices.date', [$from, $to])
            ->selectRaw('invoice_lines.item_id AS id, MAX(items.code) AS code, MAX(invoice_lines.name) AS name,
                SUM(invoice_lines.qty) AS qty,
                SUM(CASE WHEN invoices.subtotal > 0
                    THEN invoice_lines.total * (invoices.subtotal - invoices.discount_amount) / invoices.subtotal
                    ELSE 0 END) AS sales,
                SUM(invoice_lines.qty * ' . self::COST_SQL . ') AS cost')
            ->groupBy('invoice_lines.item_id')->get()->keyBy('id');

        $back = DB::table('sales_return_lines')
            ->join('sales_returns', 'sales_returns.id', '=', 'sales_return_lines.sales_return_id')
            ->leftJoin('item_batches', 'item_batches.id', '=', 'sales_return_lines.batch_id')
            ->leftJoin('items', 'items.id', '=', 'sales_return_lines.item_id')
            ->whereBetween('sales_returns.date', [$from, $to])
            ->selectRaw('sales_return_lines.item_id AS id, MAX(items.code) AS code, MAX(sales_return_lines.name) AS name,
                SUM(sales_return_lines.qty) AS qty, SUM(sales_return_lines.total) AS sales,
                SUM(sales_return_lines.qty * ' . self::COST_SQL . ') AS cost')
            ->groupBy('sales_return_lines.item_id')->get()->keyBy('id');

        $out = [];
        foreach ($sold->keys()->merge($back->keys())->unique() as $id) {
            $s = $sold->get($id);
            $r = $back->get($id);
            $sales = (float) optional($s)->sales - (float) optional($r)->sales;
            $cost = (float) optional($s)->cost - (float) optional($r)->cost;
            $out[] = [
                'item_id' => (int) $id,
                'code' => optional($s)->code ?? optional($r)->code,
                'name' => optional($s)->name ?? optional($r)->name,
                'qty' => round((float) optional($s)->qty - (float) optional($r)->qty, 2),
                'sales' => round($sales, 2),
                'cost' => round($cost, 2),
                'profit' => round($sales - $cost, 2),
                'margin' => $sales > 0 ? round(($sales - $cost) / $sales * 100, 2) : 0.0,
            ];
        }
        usort($out, fn ($a, $b) => $b['profit'] <=> $a['profit']);

        return $out;
    }
}
