<?php

namespace App\Http\Controllers;

use App\Models\Expense;
use App\Models\ExpenseCategory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ExpenseController extends Controller
{
    /** Expenses in a date range, optionally for one category. */
    public function index(Request $request): JsonResponse
    {
        $this->guard($request);

        $f = $request->validate([
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
            'category_id' => ['nullable', 'integer'],
        ]);

        $rows = Expense::query()
            ->with(['category:id,name', 'creator:id,name'])
            ->when($f['from'] ?? null, fn ($q, $d) => $q->whereDate('date', '>=', $d))
            ->when($f['to'] ?? null, fn ($q, $d) => $q->whereDate('date', '<=', $d))
            ->when($f['category_id'] ?? null, fn ($q, $c) => $q->where('expense_category_id', $c))
            ->orderByDesc('date')
            ->orderByDesc('id')
            ->get();

        return response()->json(['data' => $rows]);
    }

    public function store(Request $request): JsonResponse
    {
        $this->guard($request);

        $data = $this->validated($request);
        $this->assertActiveCategory((int) $data['expense_category_id']);
        $data['created_by'] = optional($request->user())->id;

        $expense = Expense::query()->create($data)->load(['category:id,name', 'creator:id,name']);

        return response()->json(['data' => $expense], 201);
    }

    public function update(Request $request, Expense $expense): JsonResponse
    {
        $this->guard($request);

        $data = $this->validated($request);
        // An expense may keep its (now switched-off) category, but cannot move to one.
        if ((int) $data['expense_category_id'] !== (int) $expense->expense_category_id) {
            $this->assertActiveCategory((int) $data['expense_category_id']);
        }
        $expense->update($data);

        return response()->json(['data' => $expense->load(['category:id,name', 'creator:id,name'])]);
    }

    public function destroy(Request $request, Expense $expense): JsonResponse
    {
        $this->guard($request);

        $expense->delete();

        return response()->json(['message' => 'Deleted']);
    }

    private function validated(Request $request): array
    {
        return $request->validate([
            'date' => ['required', 'date'],
            'expense_category_id' => ['required', 'integer', 'exists:expense_categories,id'],
            'amount' => ['required', 'numeric', 'gt:0', 'max:999999999999'],
            'payment_method' => ['required', Rule::in(['cash', 'bank', 'cheque'])],
            'reference' => ['nullable', 'string', 'max:120'],
            'description' => ['nullable', 'string', 'max:500'],
        ]);
    }

    private function assertActiveCategory(int $id): void
    {
        abort_unless(
            ExpenseCategory::query()->whereKey($id)->where('active', true)->exists(),
            422,
            'That expense category is switched off.'
        );
    }

    private function guard(Request $request): void
    {
        abort_unless(optional($request->user())->can_use('expenses'), 403, 'You do not have access to expenses.');
    }
}
