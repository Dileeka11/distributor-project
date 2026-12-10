<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** One draw-down of a receipt's kept overpayment against an invoice. */
class InvoiceSettlementCredit extends Model
{
    protected $fillable = ['invoice_id', 'settlement_id', 'amount'];

    protected $casts = [
        // PHP < 8.1 returns numeric DB columns as strings; keep ids integers.
        'invoice_id' => 'integer',
        'settlement_id' => 'integer',
        'amount' => 'decimal:2',
    ];

    public function invoice(): BelongsTo
    {
        return $this->belongsTo(Invoice::class);
    }

    public function settlement(): BelongsTo
    {
        return $this->belongsTo(Settlement::class);
    }
}
