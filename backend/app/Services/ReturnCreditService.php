<?php

namespace App\Services;

use App\Models\Invoice;
use App\Models\InvoiceReturnCredit;
use App\Models\InvoiceSettlementCredit;
use App\Models\SalesReturn;
use App\Models\Settlement;

/**
 * Customer credit: money a customer is owed and has left with us.
 *
 * Two sources feed it:
 *   - sales returns: goods they handed back;
 *   - receipt overpayments kept as credit (a receipt for more than was
 *     outstanding, where the extra was not handed back as change).
 *
 * It is never refunded in cash and never rewrites an earlier bill. It sits
 * against the customer until their next invoice, which draws it down — after
 * discount and tax. Returns are spent first, then receipt credit, oldest first.
 */
class ReturnCreditService
{
    /** Credit this customer still has to spend. */
    public function availableFor(int $customerId): float
    {
        $returns = SalesReturn::query()
            ->where('customer_id', $customerId)
            ->withSum('allocations as used', 'amount')
            ->get();

        $fromReturns = $returns->sum(fn ($r) => (float) $r->total - (float) ($r->used ?? 0));

        return round($fromReturns + $this->receiptCreditFor($customerId), 2);
    }

    /** Unspent overpayment credit kept from this customer's receipts. */
    public function receiptCreditFor(int $customerId): float
    {
        return round($this->receiptCredits($customerId)->get()
            ->sum(fn ($s) => (float) $s->excess - (float) ($s->used ?? 0)), 2);
    }

    /**
     * Spend up to `$wanted` of the customer's credit on this invoice, oldest
     * first, and record which return / receipt each part came from.
     *
     * Returns the amount actually taken — never more than is available, and
     * never more than the bill.
     */
    public function apply(Invoice $invoice, float $wanted): float
    {
        $this->release($invoice);

        $remaining = round(max(0.0, $wanted), 2);
        if ($remaining <= 0) {
            return 0.0;
        }

        $taken = 0.0;

        $returns = SalesReturn::query()
            ->where('customer_id', $invoice->customer_id)
            ->withSum('allocations as used', 'amount')
            ->orderBy('date')->orderBy('id')
            ->lockForUpdate()
            ->get();

        foreach ($returns as $return) {
            if ($remaining <= 0) {
                break;
            }
            $free = round((float) $return->total - (float) ($return->used ?? 0), 2);
            if ($free <= 0) {
                continue;
            }

            $use = min($free, $remaining);
            InvoiceReturnCredit::query()->create([
                'invoice_id' => $invoice->id,
                'sales_return_id' => $return->id,
                'amount' => $use,
            ]);

            $taken = round($taken + $use, 2);
            $remaining = round($remaining - $use, 2);
        }

        if ($remaining > 0) {
            $receipts = $this->receiptCredits((int) $invoice->customer_id)
                ->orderBy('date')->orderBy('id')
                ->lockForUpdate()
                ->get();

            foreach ($receipts as $receipt) {
                if ($remaining <= 0) {
                    break;
                }
                $free = round((float) $receipt->excess - (float) ($receipt->used ?? 0), 2);
                if ($free <= 0) {
                    continue;
                }

                $use = min($free, $remaining);
                InvoiceSettlementCredit::query()->create([
                    'invoice_id' => $invoice->id,
                    'settlement_id' => $receipt->id,
                    'amount' => $use,
                ]);

                $taken = round($taken + $use, 2);
                $remaining = round($remaining - $use, 2);
            }
        }

        return $taken;
    }

    /** Hand back everything this invoice had taken — for an edit or a cancel. */
    public function release(Invoice $invoice): void
    {
        InvoiceReturnCredit::query()->where('invoice_id', $invoice->id)->delete();
        InvoiceSettlementCredit::query()->where('invoice_id', $invoice->id)->delete();
    }

    private function receiptCredits(int $customerId)
    {
        return Settlement::query()
            ->where('side', 'receivable')
            ->where('customer_id', $customerId)
            ->where('excess_action', 'credit')
            ->where('excess', '>', 0)
            ->withSum('creditAllocations as used', 'amount');
    }
}
