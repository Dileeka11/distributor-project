<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Overpayment on a customer receipt.
 *
 * When a customer hands over more than they owe (bill 1000, pays 2000), the
 * receipt still posts only what was outstanding. The rest is the `excess`, and
 * `excess_action` says what happened to it:
 *   - change: handed straight back to the customer in cash;
 *   - credit: kept as customer credit, which their next invoice draws down
 *     exactly like sales-return credit.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('settlements', function (Blueprint $t) {
            $t->decimal('excess', 14, 2)->default(0)->after('amount');
            $t->string('excess_action', 10)->nullable()->after('excess');
        });

        // How much of each receipt's kept credit was spent, and on which
        // invoice. Mirrors invoice_return_credits so edit/cancel of the invoice
        // hands the credit straight back.
        Schema::create('invoice_settlement_credits', function (Blueprint $t) {
            $t->id();
            $t->foreignId('invoice_id')->constrained()->cascadeOnDelete();
            $t->foreignId('settlement_id')->constrained()->restrictOnDelete();
            $t->decimal('amount', 14, 2)->default(0);
            $t->timestamps();

            $t->unique(['invoice_id', 'settlement_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('invoice_settlement_credits');
        Schema::table('settlements', function (Blueprint $t) {
            $t->dropColumn(['excess', 'excess_action']);
        });
    }
};
