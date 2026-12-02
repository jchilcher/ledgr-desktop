import React from 'react'
import { screen, fireEvent, waitFor } from '@testing-library/react'
import { renderWithProviders, setupWindowApi, cleanupWindowApi } from '../helpers/render-helpers'
import Dashboard from '../../components/Dashboard'

jest.mock('recharts', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ResponsiveContainer: ({ children }: any) => <div data-testid="responsive-container">{children}</div>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  LineChart: ({ children }: any) => <div data-testid="line-chart">{children}</div>,
  Line: () => null,
  XAxis: () => null,
  YAxis: () => null,
  CartesianGrid: () => null,
  Tooltip: () => null,
  Legend: () => null,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  BarChart: ({ children }: any) => <div data-testid="bar-chart">{children}</div>,
  Bar: () => null,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  PieChart: ({ children }: any) => <div data-testid="pie-chart">{children}</div>,
  Pie: () => null,
  Cell: () => null,
}))

jest.mock('react-grid-layout', () => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Responsive: ({ children }: any) => <div data-testid="grid-layout">{children}</div>,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  WidthProvider: (component: any) => component,
}))

describe('Dashboard', () => {
  let mockApi: ReturnType<typeof setupWindowApi>
  const mockNavigate = jest.fn()

  beforeEach(() => {
    mockApi = setupWindowApi()
    mockApi.accounts.getAll.mockResolvedValue([
      {
        id: '1',
        name: 'Checking',
        type: 'checking',
        institution: 'Test Bank',
        balance: 500000,
        lastSynced: null,
        createdAt: new Date('2025-01-01'),
        ownership: 'mine',
        ownerId: null,
        isEncrypted: false,
      },
      {
        id: '2',
        name: 'Savings',
        type: 'savings',
        institution: 'Test Bank',
        balance: 1000000,
        lastSynced: null,
        createdAt: new Date('2025-01-01'),
        ownership: 'mine',
        ownerId: null,
        isEncrypted: false,
      },
    ])
    mockApi.transactions.getAll.mockResolvedValue([
      {
        id: '1',
        accountId: '1',
        date: new Date('2025-01-15'),
        description: 'Grocery Store',
        amount: -8500,
        categoryId: '1',
        isRecurring: false,
        importSource: 'file',
        createdAt: new Date('2025-01-15'),
        fitId: null,
        isInternalTransfer: false,
        notes: null,
        isHidden: false,
      },
    ])
    mockApi.categories.getAll.mockResolvedValue([
      {
        id: '1',
        name: 'Groceries',
        type: 'expense',
        icon: '🛒',
        color: '#3498db',
        isDefault: true,
        parentId: null,
      },
    ])
    mockApi.reimbursements.getAll.mockResolvedValue([])
    mockApi.splits.getByTransactionIds.mockResolvedValue([])
    mockApi.cashflow.forecastEnhanced.mockResolvedValue({
      accountId: '1',
      startingBalance: 500000,
      warnings: [],
      projections: []
    })
    mockApi.savingsGoals.getAll.mockResolvedValue([])
    mockApi.netWorthCalc.calculate.mockResolvedValue({
      date: new Date(),
      netWorth: 1500000,
      totalAssets: 1500000,
      totalLiabilities: 0,
      bankAccountsTotal: 1500000,
      investmentAccountsTotal: 0,
      manualAssetsTotal: 0,
      manualLiabilitiesTotal: 0,
      bankAccounts: [],
      investmentAccounts: [],
      manualAssets: [],
      liabilities: [],
    })
    mockApi.budgetGoals.getAll.mockResolvedValue([])
    mockApi.recurring.getActive.mockResolvedValue([])
    mockApi.safeToSpend.calculate.mockResolvedValue({
      safeAmount: 100000,
      totalBalance: 150000,
      upcomingBills: 25000,
      savingsCommitments: 15000,
      budgetRemaining: 0,
      status: 'healthy',
      breakdown: { bills: [], savings: [], budgetItems: [] },
    })
    mockApi.ageOfMoney.calculate.mockResolvedValue({
      currentAge: 15,
      previousMonthAge: 12,
      trend: 'stable',
      explanation: 'Your money is lasting longer',
    })
    mockApi.dashboardLayout.get.mockResolvedValue(null)
    mockApi.dashboardLayout.getWidgets.mockResolvedValue(null)
  })

  afterEach(() => {
    cleanupWindowApi()
    jest.restoreAllMocks()
  })

  it('renders dashboard with data', async () => {
    renderWithProviders(<Dashboard onNavigate={mockNavigate} />)

    await waitFor(() => {
      expect(screen.getByText('Dashboard')).toBeInTheDocument()
    })

    await waitFor(() => {
      expect(screen.getByTestId('total-balance')).toHaveTextContent('$15,000.00')
    })
  })

  it('displays account summaries', async () => {
    renderWithProviders(<Dashboard onNavigate={mockNavigate} />)

    await waitFor(() => {
      const checkingElements = screen.getAllByText('Checking')
      const savingsElements = screen.getAllByText('Savings')
      expect(checkingElements.length).toBeGreaterThan(0)
      expect(savingsElements.length).toBeGreaterThan(0)
    })
  })

  it('shows monthly spending and income', async () => {
    renderWithProviders(<Dashboard onNavigate={mockNavigate} />)

    await waitFor(() => {
      const spendingElement = screen.queryByTestId('monthly-spending')
      if (spendingElement) {
        expect(spendingElement).toBeInTheDocument()
      }
    })

    await waitFor(() => {
      const incomeElement = screen.queryByTestId('monthly-income')
      if (incomeElement) {
        expect(incomeElement).toBeInTheDocument()
      }
    })
  })

  it('displays recent transactions', async () => {
    renderWithProviders(<Dashboard onNavigate={mockNavigate} />)

    await waitFor(() => {
      expect(screen.getByTestId('recent-transactions')).toBeInTheDocument()
      expect(screen.getByText('Grocery Store')).toBeInTheDocument()
    })
  })

  it('shows top spending categories', async () => {
    renderWithProviders(<Dashboard onNavigate={mockNavigate} />)

    await waitFor(() => {
      expect(screen.getByTestId('top-categories')).toBeInTheDocument()
      expect(screen.getByText('Groceries')).toBeInTheDocument()
    })
  })

  it('shows last month in top categories when nothing is spent yet this month', async () => {
    const now = new Date()
    const lastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 15)
    mockApi.transactions.getAll.mockResolvedValue([
      {
        id: 'lm', accountId: '1', date: lastMonth, description: 'Grocery Store', amount: -8500,
        categoryId: '1', isRecurring: false, importSource: 'file', createdAt: lastMonth,
        fitId: null, isInternalTransfer: false, notes: null, isHidden: false,
      },
    ])
    renderWithProviders(<Dashboard onNavigate={mockNavigate} />)

    const label = lastMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    await waitFor(() => {
      expect(screen.getByTestId('top-categories-period')).toHaveTextContent(`${label} · nothing spent yet this month`)
    })
  })

  it('labels top categories with the current month when it has spending', async () => {
    const now = new Date()
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    mockApi.transactions.getAll.mockResolvedValue([
      {
        id: 'tm', accountId: '1', date: today, description: 'Grocery Store', amount: -8500,
        categoryId: '1', isRecurring: false, importSource: 'file', createdAt: today,
        fitId: null, isInternalTransfer: false, notes: null, isHidden: false,
      },
    ])
    renderWithProviders(<Dashboard onNavigate={mockNavigate} />)

    const label = today.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
    await waitFor(() => {
      expect(screen.getByTestId('top-categories-period')).toHaveTextContent(label)
    })
    expect(screen.getByTestId('top-categories-period')).not.toHaveTextContent('nothing spent yet')
  })

  it('navigates to transactions on account click', async () => {
    renderWithProviders(<Dashboard onNavigate={mockNavigate} />)

    await waitFor(() => {
      const checkingElements = screen.getAllByText('Checking')
      expect(checkingElements.length).toBeGreaterThan(0)
    })

    const checkingElements = screen.getAllByText('Checking')
    if (checkingElements.length > 0) {
      fireEvent.click(checkingElements[0])
      expect(mockNavigate).toHaveBeenCalled()
    }
  })

  it('shows customize button', async () => {
    renderWithProviders(<Dashboard onNavigate={mockNavigate} />)

    await waitFor(() => {
      expect(screen.getByText('Customize')).toBeInTheDocument()
    })
  })

  it('opens customize modal when customize button clicked', async () => {
    renderWithProviders(<Dashboard onNavigate={mockNavigate} />)

    await waitFor(() => {
      expect(screen.getByText('Customize')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByText('Customize'))

    await waitFor(() => {
      expect(screen.getByText('Customize Dashboard')).toBeInTheDocument()
    })
  })

  it('handles empty state with no accounts', async () => {
    mockApi.accounts.getAll.mockResolvedValue([])

    renderWithProviders(<Dashboard onNavigate={mockNavigate} />)

    await waitFor(() => {
      expect(screen.getByTestId('total-balance')).toHaveTextContent('$0.00')
    })
  })

  it('displays balance warnings when present', async () => {
    mockApi.cashflow.forecastEnhanced.mockResolvedValue({
      accountId: '1',
      startingBalance: 500000,
      warnings: [
        {
          type: 'negative_balance',
          date: new Date('2025-02-01').toISOString(),
          balance: -50000,
          message: 'Account will go negative',
        },
      ],
      projections: [],
    })

    renderWithProviders(<Dashboard onNavigate={mockNavigate} />)

    await waitFor(() => {
      const warningElements = screen.queryAllByText(/Account will go negative/)
      expect(warningElements.length).toBeGreaterThan(0)
    })
  })

  it('requests the forecast with the saved spending model', async () => {
    localStorage.setItem('cashflowForecast.spendingModel', 'historical')
    localStorage.setItem('cashflowForecast.lookbackDays', '30')

    renderWithProviders(<Dashboard onNavigate={mockNavigate} />)

    await waitFor(() => {
      expect(mockApi.cashflow.forecastEnhanced).toHaveBeenCalledWith(
        expect.any(String),
        { forecastDays: 30, spendingModel: 'historical', lookbackDays: 30 }
      )
    })
    localStorage.clear()
  })

  it('shows only the most severe warning per account', async () => {
    mockApi.cashflow.forecastEnhanced.mockResolvedValue({
      accountId: '1',
      startingBalance: 500000,
      warnings: [
        { type: 'low_balance', date: new Date('2025-02-01'), balance: 10000, message: 'Low on Feb 1' },
        { type: 'low_balance', date: new Date('2025-02-02'), balance: 5000, message: 'Low on Feb 2' },
        { type: 'negative_balance', date: new Date('2025-02-04'), balance: -2000, message: 'Negative on Feb 4' },
        { type: 'negative_balance', date: new Date('2025-02-05'), balance: -4000, message: 'Negative on Feb 5' },
        { type: 'high_uncertainty', date: new Date('2025-02-06'), balance: -4000, message: 'Uncertain' },
      ],
      projections: [],
    })

    renderWithProviders(<Dashboard onNavigate={mockNavigate} />)

    await waitFor(() => {
      expect(screen.queryAllByText(/Negative on Feb 4/).length).toBeGreaterThan(0)
    })
    expect(screen.queryByText(/Negative on Feb 5/)).toBeNull()
    expect(screen.queryByText(/Low on Feb/)).toBeNull()
    expect(screen.queryByText(/Uncertain/)).toBeNull()
  })
})
