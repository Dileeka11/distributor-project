<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Expense extends Model
{
    protected $fillable = [
        'date', 'expense_category_id', 'amount', 'payment_method', 'reference', 'description', 'created_by',
    ];

    protected $casts = [
        'date' => 'date:Y-m-d',
        'expense_category_id' => 'integer',
        'amount' => 'float',
        'created_by' => 'integer',
    ];

    public function category(): BelongsTo
    {
        return $this->belongsTo(ExpenseCategory::class, 'expense_category_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
