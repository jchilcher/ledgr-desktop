import { BudgetDatabase } from './database';
import { CategoryRule } from '../shared/types';
import {
  CategorizationEngine as CoreCategorizationEngine,
  getDefaultRules,
} from '@ledgr/core';

export type ImportCategorizer = (description: string, amount: number) => { categoryId: string; source: 'rule' | 'auto' } | null;

/**
 * Categorization engine that automatically assigns categories to transactions
 * based on pattern matching rules
 */
export class CategorizationEngine {
  private coreEngine: CoreCategorizationEngine;

  constructor(private db: BudgetDatabase) {
    this.coreEngine = new CoreCategorizationEngine({
      getCategoryRules: () => this.db.getCategoryRules(),
      getCategories: () => this.db.getCategories(),
      updateTransaction: (id, updates) => this.db.updateTransaction(id, updates),
      createCategoryRule: (rule) => this.db.createCategoryRule(rule),
      getTransactions: () => this.db.getTransactions(),
    });
  }

  /**
   * Find the best matching category for a transaction description
   * Returns the category ID or null if no match found
   */
  categorize(description: string): string | null {
    return this.coreEngine.categorize(description);
  }

  private importCategorizer: ImportCategorizer | null = null;

  /** Use learned categories (your history) on import, not just rules. */
  setImportCategorizer(fn: ImportCategorizer): void {
    this.importCategorizer = fn;
  }

  /**
   * Category for a newly imported transaction, and where it came from.
   * Returns null when nothing is confident enough (left for review).
   */
  categorizeForImport(description: string, amount: number): { categoryId: string; source: 'rule' | 'auto' } | null {
    if (this.importCategorizer) return this.importCategorizer(description, amount);
    const categoryId = this.categorize(description);
    return categoryId ? { categoryId, source: 'rule' } : null;
  }

  /**
   * Apply categorization rules to existing transactions
   * @param onlyUncategorized - If true, only categorize transactions without a category
   * @returns Object with count of updated transactions
   */
  applyRulesToTransactions(onlyUncategorized: boolean = false): { updated: number; total: number } {
    return this.coreEngine.applyRulesToTransactions(onlyUncategorized);
  }

  /**
   * Create a new categorization rule from a transaction
   * This is used when a user manually categorizes a transaction
   * and wants to apply the same category to similar transactions
   */
  createRuleFromTransaction(description: string, categoryId: string): CategoryRule {
    return this.coreEngine.createRuleFromTransaction(description, categoryId);
  }

  /**
   * Get default categorization rules for common merchants
   * These are suggested rules that users can optionally add
   */
  getDefaultRules(): Omit<CategoryRule, 'id' | 'createdAt'>[] {
    return getDefaultRules(this.db.getCategories());
  }

  /**
   * Install default categorization rules
   */
  installDefaultRules(): void {
    this.coreEngine.installDefaultRules();
  }
}
