import { createTestDatabase, type TestDatabaseContext } from './helpers/test-database'
import { makeAccount, makeTransaction, makeRecurringItem } from './helpers/mock-data'
import { IPCHandlers } from '../ipc-handlers'
import { ipcMain, app } from 'electron'
import * as fs from 'fs'
import * as os from 'os'
import * as path from 'path'
import type { SpendingPlanResult, ReviewGroup, MaintenanceSummary } from '../../shared/money-types'

jest.mock('electron', () => ({
  ipcMain: { handle: jest.fn(), removeHandler: jest.fn() },
  dialog: { showOpenDialog: jest.fn(), showSaveDialog: jest.fn() },
  BrowserWindow: { getAllWindows: jest.fn(() => []) },
  app: { getPath: jest.fn(() => '/tmp'), getVersion: jest.fn(() => '1.0.0') },
  shell: { openExternal: jest.fn() },
}))

const WF = (merchant: string, date: string) =>
  `PURCHASE                                AUTHORIZED ON   ${date} ${merchant}        SALEM          MA  S000000000000000   CARD 0000`

function daysFromToday(n: number): Date {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() + n)
  return d
}

describe('IPC Handlers - money features', () => {
  let ctx: TestDatabaseContext
  let getHandler: (channel: string) => (...args: unknown[]) => unknown
  const ev = { senderFrame: { url: 'file:///test' } } as unknown as Electron.IpcMainInvokeEvent

  beforeEach(() => {
    (ipcMain.handle as jest.Mock).mockClear()
    ctx = createTestDatabase()
    new IPCHandlers(ctx.db)
    const mockHandle = ipcMain.handle as jest.Mock
    getHandler = (channel: string) => {
      const call = mockHandle.mock.calls.find(c => c[0] === channel)
      if (!call) throw new Error(`no handler ${channel}`)
      return (...args: unknown[]) => call[1](ev, ...args)
    }
  })

  afterEach(() => ctx.cleanup())

  const category = (name: string) => ctx.db.getCategories().find(c => c.name === name)!

  it('remembers a category you pick as yours, and rule re-runs never overwrite it', async () => {
    const acct = ctx.db.createAccount(makeAccount())
    const t = ctx.db.createTransaction(makeTransaction({ accountId: acct.id, description: 'TOLL BROTHERS DESIGN', amount: -5000 }))
    await getHandler('transactions:update')(t.id, { categoryId: category('Shopping').id })
    expect(ctx.db.getTransactionById(t.id)!.categorySource).toBe('manual')

    ctx.db.createCategoryRule({ pattern: 'toll', categoryId: category('Transportation').id, priority: 50 })
    await getHandler('categoryRules:applyToTransactions')(false)
    expect(ctx.db.getTransactionById(t.id)!.categoryId).toBe(category('Shopping').id)
  })

  it('groups uncategorised transactions by merchant and learns from your past choices', async () => {
    const acct = ctx.db.createAccount(makeAccount())
    const dining = category('Dining Out') ?? category('Restaurants')
    for (const d of ['01/02', '01/09', '01/16']) {
      ctx.db.createTransaction(makeTransaction({ accountId: acct.id, description: WF('LENNYS BURGER #12', d), amount: -1500, categoryId: dining.id, date: daysFromToday(-60) }))
    }
    const uncat = category('Uncategorized')
    const a = ctx.db.createTransaction(makeTransaction({ accountId: acct.id, description: WF('LENNYS BURGER #99', '11/02'), amount: -1700, categoryId: uncat.id }))
    const b = ctx.db.createTransaction(makeTransaction({ accountId: acct.id, description: WF('LENNYS BURGER #99', '11/09'), amount: -1600, categoryId: uncat.id }))

    const groups = await getHandler('categorize:reviewGroups')() as ReviewGroup[]
    expect(groups).toHaveLength(1)
    expect(groups[0]).toMatchObject({ merchant: 'Lennys Burger', count: 2, total: -3300 })
    expect(groups[0].suggestion).toMatchObject({ categoryId: dining.id, source: 'merchant' })

    const result = await getHandler('categorize:autoApply')() as { updated: number }
    expect(result.updated).toBe(2)
    expect(ctx.db.getTransactionById(a.id)!).toMatchObject({ categoryId: dining.id, categorySource: 'auto' })
    expect(ctx.db.getTransactionById(b.id)!.categoryId).toBe(dining.id)
  })

  it('keeps recurring items current: rolls dates forward and matches payments', async () => {
    const acct = ctx.db.createAccount(makeAccount())
    const start = daysFromToday(-95)
    const bill = ctx.db.createRecurringItem(makeRecurringItem({
      description: 'APX SUREPAY', amount: -20000, accountId: acct.id, nextOccurrence: start, startDate: start, dayOfMonth: start.getDate(),
    }))
    // Paid on time every month, but older versions left these reminders "overdue"
    for (let k = 0; k < 4; k++) {
      const due = new Date(start); due.setMonth(due.getMonth() + k)
      if (due > daysFromToday(0)) break
      ctx.db.createTransaction(makeTransaction({ accountId: acct.id, description: 'APX              SUREPAY-S1 261120', amount: -21000, date: due }))
      ctx.db.createRecurringPayment({ recurringItemId: bill.id, dueDate: due, amount: -20000, status: 'overdue' })
    }
    const summary = await getHandler('recurring:maintain')() as MaintenanceSummary
    expect(summary.datesRolledForward).toBe(1)
    expect(summary.paymentsMatched).toBeGreaterThanOrEqual(3)
    const item = ctx.db.getRecurringItemById(bill.id)!
    expect(item.nextOccurrence >= daysFromToday(0)).toBe(true)
    expect(item.amount).toBe(-21000)
    const overdue = ctx.db.getAllRecurringPayments().filter(p => p.status === 'overdue')
    expect(overdue).toHaveLength(0)
  })

  it('counts every account and says how much to move to checking', async () => {
    const checking = ctx.db.createAccount(makeAccount({ name: 'Checking', type: 'checking', balance: 50000 }))
    ctx.db.createAccount(makeAccount({ name: 'Savings', type: 'savings', balance: 1000000 }))
    ctx.db.createRecurringItem(makeRecurringItem({ description: 'Rent', amount: -280000, accountId: checking.id, nextOccurrence: daysFromToday(10), startDate: daysFromToday(-20) }))

    const result = await getHandler('spendingPlan:get')({}) as SpendingPlanResult
    expect(result.plan.breakdown.startingBalance).toBe(1050000)
    expect(result.setAside).toBe(0)
    // $2,800 rent against $500 in checking, keeping the $100 cushion
    expect(result.savingsBackup).toMatchObject({ alreadyCounted: true, needed: 240000, covers: true, accountNames: ['Savings'] })
  })

  it('works out safe to spend until payday from the chosen accounts', async () => {
    const checking = ctx.db.createAccount(makeAccount({ name: 'Checking', type: 'checking', balance: 50000 }))
    ctx.db.createAccount(makeAccount({ name: 'Savings', type: 'savings', balance: 1000000 }))
    ctx.db.createRecurringItem(makeRecurringItem({ description: 'Payroll', amount: 250000, frequency: 'biweekly', itemType: 'cashflow', enableReminders: false, accountId: checking.id, nextOccurrence: daysFromToday(5), startDate: daysFromToday(-9) }))
    ctx.db.createRecurringItem(makeRecurringItem({ description: 'Rent', amount: -280000, accountId: checking.id, nextOccurrence: daysFromToday(10), startDate: daysFromToday(-20) }))

    await getHandler('spendingPlan:setSettings')({ accountIds: [checking.id] })
    const result = await getHandler('spendingPlan:get')({ lookbackDays: 90 }) as SpendingPlanResult
    expect(result.plan.breakdown.accounts.map(a => a.name)).toEqual(['Checking'])
    expect(result.setAside).toBe(1000000)
    expect(result.plan.nextPayday?.description).toBe('Payroll')
    // $500 now + $2,500 paycheck - $2,800 rent leaves $200 at the low point; minus the $100 cushion
    expect(result.plan.breakdown.lowPointBalance).toBe(20000)
    expect(result.plan.safeToSpend).toBe(10000)
    expect(result.bills.find(b => b.name === 'Rent')).toMatchObject({ priority: 'essential', isDefault: true })

    await getHandler('spendingPlan:setSettings')({ cushion: 0 })
    const again = await getHandler('spendingPlan:get')({}) as SpendingPlanResult
    expect(again.plan.safeToSpend).toBe(20000)
  })

  it('removes transactions imported twice, keeping links and flags, after a backup', async () => {
    const backupDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledgr-dup-'))
    ;(app.getPath as jest.Mock).mockReturnValue(backupDir)
    const acct = ctx.db.createAccount(makeAccount())
    const day = daysFromToday(-400)
    const first = ctx.db.createTransaction(makeTransaction({ accountId: acct.id, description: 'APX SUREPAY-S1 250121 XXXXX0000', amount: -15000, date: day }))
    const second = ctx.db.createTransaction(makeTransaction({ accountId: acct.id, description: 'APX              SUREPAY-S1 250121       XXXXX0000', amount: -15000, date: day }))
    // the re-imported copy arrived months later; the first copy is the one a bill payment points at
    ctx.db.rawDb.prepare('UPDATE transactions SET createdAt = ? WHERE id = ?').run(Date.now(), second.id)
    ctx.db.rawDb.prepare('UPDATE transactions SET createdAt = ? WHERE id = ?').run(Date.now() - 180 * 86400000, first.id)
    ctx.db.updateTransaction(second.id, { isInternalTransfer: false, notes: 'paid early' })
    const bill = ctx.db.createRecurringItem(makeRecurringItem({ description: 'APX SUREPAY', accountId: acct.id }))
    const payment = ctx.db.createRecurringPayment({ recurringItemId: bill.id, dueDate: day, amount: -15000, status: 'paid', transactionId: first.id, paidDate: day })

    const report = await getHandler('transactions:findDuplicates')() as { rowsToRemove: number; extraSpending: number }
    expect(report).toMatchObject({ rowsToRemove: 1, extraSpending: 15000 })

    const result = await getHandler('transactions:removeDuplicates')() as { removed: number; backupPath: string }
    expect(result.removed).toBe(1)
    expect(fs.existsSync(result.backupPath)).toBe(true)
    const remaining = ctx.db.getTransactionsByAccount(acct.id)
    expect(remaining).toHaveLength(1)
    // the linked copy was kept; the notes from the other copy came with it
    expect(remaining[0].id).toBe(first.id)
    expect(remaining[0].notes).toBe('paid early')
    expect(ctx.db.getRecurringPaymentById(payment.id)!.transactionId).toBe(first.id)
    expect(((await getHandler('transactions:findDuplicates')()) as { rowsToRemove: number }).rowsToRemove).toBe(0)
    fs.rmSync(backupDir, { recursive: true, force: true })
  })

  it('flags accounts whose data has gone stale', async () => {
    const card = ctx.db.createAccount(makeAccount({ name: 'Card', type: 'credit' }))
    for (let i = 0; i < 12; i++) {
      ctx.db.createTransaction(makeTransaction({ accountId: card.id, amount: -1000, date: daysFromToday(-200 - i) }))
    }
    const fresh = await getHandler('accounts:freshness')() as Array<{ name: string; stale: boolean }>
    expect(fresh.find(f => f.name === 'Card')).toMatchObject({ stale: true })
  })
})
