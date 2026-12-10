<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Expense categories (rent, fuel, salaries…) and the expenses recorded against them. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('expense_categories', function (Blueprint $t) {
            $t->id();
            $t->string('name', 120)->unique();
            $t->string('description', 500)->nullable();
            $t->boolean('active')->default(true);
            $t->timestamps();
        });

        Schema::create('expenses', function (Blueprint $t) {
            $t->id();
            $t->date('date');
            $t->foreignId('expense_category_id')->constrained()->restrictOnDelete();
            $t->decimal('amount', 14, 2);
            $t->enum('payment_method', ['cash', 'bank', 'cheque'])->default('cash');
            $t->string('reference', 120)->nullable();   // bill / cheque / transfer no.
            $t->string('description', 500)->nullable();
            $t->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $t->timestamps();
            $t->index(['date', 'expense_category_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('expenses');
        Schema::dropIfExists('expense_categories');
    }
};
