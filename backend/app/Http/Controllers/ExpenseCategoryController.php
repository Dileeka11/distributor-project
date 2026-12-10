<?php

namespace App\Http\Controllers;

use App\Models\ExpenseCategory;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class ExpenseCategoryController extends Controller
{
    public function index(Request $request): JsonResponse
    {
        $this->guard($request);

        $rows = ExpenseCategory::query()
            ->withCount('expenses')
            ->withSum('expenses', 'amount')
            ->orderBy('name')
            ->get();

        return response()->json(['data' => $rows]);
    }

    public function store(Request $request): JsonResponse
    {
        $this->guard($request);

        $cat = ExpenseCategory::query()->create($this->validated($request));

        return response()->json(['data' => $cat], 201);
    }

    public function update(Request $request, ExpenseCategory $expenseCategory): JsonResponse
    {
        $this->guard($request);

        $expenseCategory->update($this->validated($request, $expenseCategory));

        return response()->json(['data' => $expenseCategory]);
    }

    public function destroy(Request $request, ExpenseCategory $expenseCategory): JsonResponse
    {
        $this->guard($request);
        abort_if(
            $expenseCategory->expenses()->exists(),
            422,
            'This category has expenses recorded — switch it off instead of deleting it.'
        );

        $expenseCategory->delete();

        return response()->json(['message' => 'Deleted']);
    }

    private function validated(Request $request, ?ExpenseCategory $cat = null): array
    {
        return $request->validate([
            'name' => ['required', 'string', 'max:120', Rule::unique('expense_categories', 'name')->ignore(optional($cat)->id)],
            'description' => ['nullable', 'string', 'max:500'],
            'active' => ['boolean'],
        ]);
    }

    private function guard(Request $request): void
    {
        abort_unless(optional($request->user())->can_use('expenses'), 403, 'You do not have access to expenses.');
    }
}
