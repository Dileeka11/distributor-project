<?php

namespace App\Http\Controllers;

use App\Http\Requests\StoreCustomerRequest;
use App\Models\Customer;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class CustomerController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $q = trim((string) $request->input('q'));
        $type = trim((string) $request->input('type'));

        $rows = Customer::query()
            ->withSum('invoices as paid_total', 'paid')
            ->when($q !== '', fn ($qb) => $qb->where(function ($w) use ($q) {
                $w->where('name', 'like', "%{$q}%")
                    ->orWhere('code', 'like', "%{$q}%")
                    ->orWhere('contact', 'like', "%{$q}%");
            }))
            ->when($type !== '', fn ($qb) => $qb->where('type', $type))
            ->orderBy('name')->get();

        // What we owe each customer: unspent sales-return credit plus receipt
        // overpayments kept as credit. Same figure the invoice screen offers.
        $credit = $this->creditByCustomer();
        $rows->each(fn (Customer $c) => $c->setAttribute('credit_available', $credit[$c->id] ?? 0));

        return response()->json(['data' => $rows]);
    }

    /** @return array<int, float> customer_id => unspent credit */
    private function creditByCustomer(): array
    {
        $out = [];
        $add = function ($rows, int $sign) use (&$out) {
            foreach ($rows as $customerId => $amt) {
                $out[(int) $customerId] = round(($out[(int) $customerId] ?? 0) + $sign * (float) $amt, 2);
            }
        };

        $add(DB::table('sales_returns')->groupBy('customer_id')
            ->selectRaw('customer_id, SUM(total) AS amt')->pluck('amt', 'customer_id'), 1);
        $add(DB::table('invoice_return_credits')
            ->join('sales_returns', 'sales_returns.id', '=', 'invoice_return_credits.sales_return_id')
            ->groupBy('sales_returns.customer_id')
            ->selectRaw('sales_returns.customer_id AS customer_id, SUM(invoice_return_credits.amount) AS amt')
            ->pluck('amt', 'customer_id'), -1);

        $add(DB::table('settlements')
            ->where('side', 'receivable')->where('excess_action', 'credit')->whereNotNull('customer_id')
            ->groupBy('customer_id')
            ->selectRaw('customer_id, SUM(excess) AS amt')->pluck('amt', 'customer_id'), 1);
        $add(DB::table('invoice_settlement_credits')
            ->join('settlements', 'settlements.id', '=', 'invoice_settlement_credits.settlement_id')
            ->whereNotNull('settlements.customer_id')
            ->groupBy('settlements.customer_id')
            ->selectRaw('settlements.customer_id AS customer_id, SUM(invoice_settlement_credits.amount) AS amt')
            ->pluck('amt', 'customer_id'), -1);

        return array_map(fn ($v) => max(0.0, $v), $out);
    }

    public function store(StoreCustomerRequest $request): JsonResponse
    {
        $customer = Customer::query()->create($request->validated());

        return response()->json(['data' => $customer], 201);
    }

    public function update(StoreCustomerRequest $request, Customer $customer): JsonResponse
    {
        $customer->update($request->validated());

        return response()->json(['data' => $customer]);
    }

    public function destroy(Customer $customer): JsonResponse
    {
        abort_if($customer->invoices()->exists(), 422, 'Cannot delete customer with linked invoices');
        $customer->delete();

        return response()->json(['message' => 'Deleted']);
    }
}
