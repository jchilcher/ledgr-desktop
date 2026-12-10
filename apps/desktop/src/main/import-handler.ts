import { BudgetDatabase } from './database';
import { parseCSV } from './csv-parser';
import { parseOFX } from './ofx-parser';
import { ImportResult } from '../shared/window';
import { CategorizationEngine, ImportCategorizer } from './categorization-engine';
import { normalizeDescriptionForDuplicates } from '@ledgr/core';
import * as path from 'path';

/**
 * Import transactions from a file (CSV, OFX, or QFX) into a specific account
 */
export async function importTransactionsFromFile(
  db: BudgetDatabase,
  accountId: string,
  filePath: string,
  importCategorizer?: ImportCategorizer
): Promise<ImportResult> {
  try {
    // Detect file type by extension
    const extension = path.extname(filePath).toLowerCase();

    let parseResult;
    if (extension === '.csv') {
      parseResult = parseCSV(filePath);
    } else if (extension === '.ofx' || extension === '.qfx') {
      parseResult = parseOFX(filePath);
    } else {
      return {
        success: false,
        imported: 0,
        duplicates: 0,
        errors: 0,
        error: `Unsupported file format: ${extension}. Supported formats: .csv, .ofx, .qfx`,
      };
    }

    if (!parseResult.success) {
      return {
        success: false,
        imported: 0,
        duplicates: 0,
        errors: 0,
        error: parseResult.error,
      };
    }

    // Get the uncategorized category (for transactions without a category)
    // Create it if it doesn't exist
    const categories = db.getCategories();
    let uncategorizedCategory = categories.find(c => c.name === 'Uncategorized');

    if (!uncategorizedCategory) {
      // Create the Uncategorized category
      uncategorizedCategory = db.createCategory({
        name: 'Uncategorized',
        type: 'expense',
        icon: '❓',
        color: '#9E9E9E',
        isDefault: true,
      });
    }

    // Initialize categorization engine
    const categorizationEngine = new CategorizationEngine(db);
    if (importCategorizer) categorizationEngine.setImportCategorizer(importCategorizer);

    // Existing rows by (date, description ignoring spacing/case, amount). Each
    // existing row matches one incoming row, so repeated identical purchases
    // on one day are still imported when only some were imported before.
    const existingCounts = new Map<string, number>();
    const dupKey = (date: Date, description: string, cents: number) =>
      `${date.getTime()}|${normalizeDescriptionForDuplicates(description)}|${cents}`;
    for (const existing of db.getTransactionsByAccount(accountId)) {
      const k = dupKey(existing.date, existing.description, existing.amount);
      existingCounts.set(k, (existingCounts.get(k) ?? 0) + 1);
    }

    let imported = 0;
    let duplicates = 0;
    let errors = parseResult.skipped;

    for (const parsedTx of parseResult.transactions) {
      // Check for duplicate (same date, description, and amount)
      // Note: existing amounts are in cents, parsedTx.amount is in dollars
      const parsedAmountInCents = Math.round(parsedTx.amount * 100);
      const k = dupKey(parsedTx.date, parsedTx.description, parsedAmountInCents);
      const remaining = existingCounts.get(k) ?? 0;
      if (remaining > 0) {
        existingCounts.set(k, remaining - 1);
        duplicates++;
        continue;
      }

      try {
        // Try to auto-categorize the transaction
        const suggested = categorizationEngine.categorizeForImport(parsedTx.description, parsedAmountInCents);
        const categoryId = suggested?.categoryId || uncategorizedCategory.id;

        // Create the transaction (convert parsed dollar amount to cents)
        db.createTransaction({
          accountId,
          date: parsedTx.date,
          description: parsedTx.description,
          amount: parsedAmountInCents,
          categoryId,
          categorySource: suggested?.source ?? null,
          isRecurring: false,
          importSource: 'file',
        });
        imported++;
      } catch (error) {
        errors++;
      }
    }

    return {
      success: true,
      imported,
      duplicates,
      errors,
    };
  } catch (error) {
    return {
      success: false,
      imported: 0,
      duplicates: 0,
      errors: 0,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Legacy function for backwards compatibility
 * @deprecated Use importTransactionsFromFile instead
 */
export async function importTransactionsFromCSV(
  db: BudgetDatabase,
  accountId: string,
  filePath: string
): Promise<ImportResult> {
  return importTransactionsFromFile(db, accountId, filePath);
}
