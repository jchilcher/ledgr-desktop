import React, { useEffect, useState } from 'react';

export type AnalyticsToolId =
  | 'spending' | 'trends' | 'velocity' | 'seasonal'
  | 'income-vs-expenses' | 'income-analysis'
  | 'cashflow' | 'category-forecast'
  | 'health' | 'recovery' | 'simulator' | 'emergency' | 'debt'
  | 'month-review' | 'year-review'
  | 'anomalies' | 'subscriptions' | 'migration';

interface AnalyticsLandingProps {
  onSelectTool: (tool: AnalyticsToolId | null) => void;
  activeToolId: AnalyticsToolId | null;
}

interface ToolDef {
  id: AnalyticsToolId;
  icon: string;
  name: string;
  description: string;
  /** Specialist tools are tucked behind "More tools" to keep the list short */
  advanced?: boolean;
}

interface ToolGroup {
  name: string;
  icon: string;
  tools: ToolDef[];
}

// Grouped by the question people are asking, in plain words
const groups: ToolGroup[] = [
  {
    name: 'Where my money goes',
    icon: '\uD83D\uDCCA',
    tools: [
      { id: 'spending', icon: '\uD83E\uDD67', name: 'By category', description: 'See where your money goes, category by category, down to each transaction' },
      { id: 'month-review', icon: '\uD83D\uDDD3\uFE0F', name: 'This month', description: 'A plain-language summary of the month' },
      { id: 'trends', icon: '\uD83D\uDCC8', name: 'Trends', description: 'How each category changes month to month' },
      { id: 'subscriptions', icon: '\uD83D\uDCB3', name: 'Subscriptions', description: 'Recurring charges you might want to cancel' },
      { id: 'anomalies', icon: '\uD83D\uDD0D', name: 'Unusual charges', description: "Charges that don't match your usual patterns" },
      { id: 'velocity', icon: '\u26A1', name: 'Budget pace', description: 'How fast you are spending against each budget', advanced: true },
      { id: 'seasonal', icon: '\uD83D\uDCC5', name: 'Seasonal', description: 'How spending changes through the year', advanced: true },
      { id: 'migration', icon: '\uD83D\uDD00', name: 'Category shifts', description: 'How spending moves between categories over time', advanced: true },
    ],
  },
  {
    name: 'Income',
    icon: '\uD83D\uDCB5',
    tools: [
      { id: 'income-vs-expenses', icon: '\u2696\uFE0F', name: 'Income vs spending', description: 'Are you earning more than you spend?' },
      { id: 'income-analysis', icon: '\uD83D\uDCC8', name: 'Income sources', description: 'Where your money comes from and how steady it is', advanced: true },
    ],
  },
  {
    name: "What's coming",
    icon: '\uD83D\uDD2E',
    tools: [
      { id: 'cashflow', icon: '\uD83D\uDCC9', name: 'Cash flow forecast', description: 'Your balance day by day, from bills, paychecks and usual spending' },
      { id: 'simulator', icon: '\uD83D\uDD04', name: 'What if…', description: 'Try a change (new bill, raise, cutting a habit) and see the effect' },
      { id: 'category-forecast', icon: '\uD83C\uDFAF', name: 'Category forecast', description: 'Predicted spending by category for coming months', advanced: true },
    ],
  },
  {
    name: 'When money is tight',
    icon: '\uD83D\uDEA8',
    tools: [
      { id: 'emergency', icon: '\uD83D\uDEA8', name: 'Cut costs fast', description: 'Which expenses can be paused when money is tight' },
      { id: 'recovery', icon: '\uD83D\uDD27', name: 'Recovery plan', description: 'A step-by-step plan to get back on track' },
      { id: 'debt', icon: '\uD83D\uDCC9', name: 'Pay off debt', description: 'The fastest or cheapest way to pay off debt' },
    ],
  },
  {
    name: 'Big picture',
    icon: '\u2764\uFE0F',
    tools: [
      { id: 'health', icon: '\uD83D\uDC93', name: 'Health score', description: 'An overall score for your financial wellbeing, and what would raise it' },
      { id: 'year-review', icon: '\uD83C\uDFC6', name: 'Year in review', description: 'Your year at a glance' },
    ],
  },
];

const ADVANCED_KEY = 'analytics.showAdvanced';

const AnalyticsLanding: React.FC<AnalyticsLandingProps> = ({ onSelectTool, activeToolId }) => {
  const [showAdvanced, setShowAdvanced] = useState<boolean>(() => {
    try { return localStorage.getItem(ADVANCED_KEY) === '1'; } catch { return false; }
  });

  useEffect(() => {
    if (activeToolId === null) {
      onSelectTool('spending');
    }
  }, [activeToolId, onSelectTool]);

  const toggleAdvanced = () => {
    setShowAdvanced(prev => {
      try { localStorage.setItem(ADVANCED_KEY, prev ? '0' : '1'); } catch { /* storage unavailable */ }
      return !prev;
    });
  };

  const advancedCount = groups.reduce((n, g) => n + g.tools.filter(t => t.advanced).length, 0);

  return (
    <nav className="analytics-nav">
      {groups.map((group) => {
        // An advanced tool that is open stays visible
        const tools = group.tools.filter(t => showAdvanced || !t.advanced || t.id === activeToolId);
        return (
          <div key={group.name} className="analytics-nav-group">
            <div className="analytics-nav-group-label">{group.name}</div>
            <div className="analytics-nav-tools">
              {tools.map((tool) => (
                <button
                  key={tool.id}
                  className={`analytics-nav-tool ${activeToolId === tool.id ? 'active' : ''}`}
                  onClick={() => onSelectTool(tool.id)}
                  data-tooltip={tool.description}
                  title={tool.description}
                >
                  <span className="analytics-nav-tool-icon">{tool.icon}</span>
                  <span className="analytics-nav-tool-name">{tool.name}</span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
      <div className="analytics-nav-group">
        <button className="analytics-nav-tool" onClick={toggleAdvanced} data-testid="analytics-more-tools">
          <span className="analytics-nav-tool-icon">{showAdvanced ? '\u2212' : '+'}</span>
          <span className="analytics-nav-tool-name">{showAdvanced ? 'Fewer tools' : `More tools (${advancedCount})`}</span>
        </button>
      </div>
    </nav>
  );
};

export default AnalyticsLanding;
