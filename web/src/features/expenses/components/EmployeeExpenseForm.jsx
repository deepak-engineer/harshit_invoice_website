import React from 'react';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Send } from 'lucide-react';
import {
  CreateExpenseSchema,
  ExpenseCategories,
  paiseFromRupeesString,
  toIstDate,
} from '@crons/shared';
import { Button } from '@astryxdesign/core/Button';
import { Selector } from '@astryxdesign/core/Selector';
import { TextInput } from '@astryxdesign/core/TextInput';
import { AppCard } from '../../../components/ui/AstryxUI';

const CATEGORY_VALUES = Object.values(ExpenseCategories);
const CATEGORY_OPTIONS = CATEGORY_VALUES.map((cat) => ({ value: cat, label: cat }));

const ExpenseFormUiSchema = z
  .object({
    amount: z.string().trim().min(1, 'Enter expense amount in INR'),
    category: z.enum(CATEGORY_VALUES),
    expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a valid expense date'),
    bill_number: z.string().trim().max(64, 'Bill number must be 64 characters or fewer').optional(),
    description: z.string().trim().max(2000, 'Description is too long').optional(),
  })
  .superRefine((vals, ctx) => {
    let paise = 0;
    try {
      paise = paiseFromRupeesString(vals.amount);
    } catch {
      ctx.addIssue({
        code: 'custom',
        path: ['amount'],
        message: 'Enter a valid INR amount (e.g. 250 or 250.50)',
      });
      return;
    }
    const parsed = CreateExpenseSchema.safeParse({
      category: vals.category,
      amount_paise: paise,
      expense_date: vals.expense_date,
      bill_number: vals.bill_number ? vals.bill_number : null,
      description: vals.description ? vals.description : undefined,
    });
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        ctx.addIssue({
          code: 'custom',
          path: issue.path[0] === 'amount_paise' ? ['amount'] : issue.path,
          message: issue.message,
        });
      }
    }
  });

export const EmployeeExpenseForm = ({ isSubmitting, onSubmitExpense }) => {
  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(ExpenseFormUiSchema),
    defaultValues: {
      amount: '',
      category: ExpenseCategories.TRAVEL,
      expense_date: toIstDate(),
      bill_number: '',
      description: '',
    },
  });

  const errorMessages = Object.values(errors)
    .map((e) => e?.message)
    .filter(Boolean);

  const submitForm = async (vals) => {
    const payload = CreateExpenseSchema.parse({
      category: vals.category,
      amount_paise: paiseFromRupeesString(vals.amount),
      expense_date: vals.expense_date,
      bill_number: vals.bill_number?.trim() ? vals.bill_number.trim() : null,
      description: vals.description?.trim() ? vals.description.trim() : undefined,
    });
    await onSubmitExpense(payload);
    reset({
      amount: '',
      category: ExpenseCategories.TRAVEL,
      expense_date: toIstDate(),
      bill_number: '',
      description: '',
    });
  };

  return (
    <AppCard padding={6}>
      <h2 className="font-display font-bold text-lg text-zinc-950 dark:text-zinc-50 mb-4">
        Submit New Claim
      </h2>
      {errorMessages.length > 0 && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300"
        >
          <p className="font-semibold mb-1">Please fix the following before submitting:</p>
          <ul className="list-disc pl-4 space-y-0.5">
            {errorMessages.map((msg, idx) => (
              <li key={idx}>{msg}</li>
            ))}
          </ul>
        </div>
      )}

      <form onSubmit={handleSubmit(submitForm)} noValidate className="space-y-4">
        <Controller
          name="amount"
          control={control}
          render={({ field }) => (
            <TextInput
              type="text"
              inputMode="decimal"
              label="Amount (INR)"
              width="100%"
              value={field.value}
              onChange={(val) => field.onChange(val)}
              placeholder="e.g. 500.00"
              errorMessage={errors.amount?.message}
              validationState={errors.amount ? 'invalid' : undefined}
              isRequired
            />
          )}
        />

        <Controller
          name="category"
          control={control}
          render={({ field }) => (
            <Selector
              label="Category"
              width="100%"
              value={field.value}
              onChange={(val) => field.onChange(String(val))}
              options={CATEGORY_OPTIONS}
            />
          )}
        />

        <Controller
          name="expense_date"
          control={control}
          render={({ field }) => (
            <TextInput
              type="date"
              label="Expense Date (IST)"
              width="100%"
              value={field.value}
              onChange={(val) => field.onChange(val)}
              errorMessage={errors.expense_date?.message}
              validationState={errors.expense_date ? 'invalid' : undefined}
              isRequired
            />
          )}
        />

        <Controller
          name="bill_number"
          control={control}
          render={({ field }) => (
            <TextInput
              type="text"
              label="Bill / Invoice Number (Optional)"
              width="100%"
              value={field.value || ''}
              onChange={(val) => field.onChange(val)}
              placeholder="e.g. INV-2026-041"
              errorMessage={errors.bill_number?.message}
              validationState={errors.bill_number ? 'invalid' : undefined}
            />
          )}
        />

        <div>
          <label
            htmlFor="expense-description"
            className="block text-xs font-mono uppercase tracking-wider font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
          >
            Description / Remarks
          </label>
          <textarea
            id="expense-description"
            rows={3}
            {...register('description')}
            placeholder="Purpose, route, branch visit details..."
            className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-white/15 rounded-xl text-sm text-zinc-950 dark:text-zinc-50 outline-none focus:border-[#3E0F8D] dark:focus:border-[#9564DD]"
          />
          {errors.description && (
            <p className="mt-1 text-xs text-red-600 dark:text-red-400">{errors.description.message}</p>
          )}
        </div>

        <Button
          type="submit"
          variant="primary"
          size="lg"
          width="100%"
          icon={<Send className="w-4 h-4" aria-hidden="true" />}
          label="Submit Expense Claim"
          isLoading={isSubmitting}
        />
      </form>
    </AppCard>
  );
};

export default EmployeeExpenseForm;
