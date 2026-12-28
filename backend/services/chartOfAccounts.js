'use strict';

// Chart of Accounts — canonical account reference for OmniStore double-entry
// posting. No database is created here; this is a pure reference module used
// by the voucher/journal layer to validate account codes and classify
// debit/credit normal balances.
//
// Account codes follow a standard numeric scheme:
//   1xxx Assets
//   2xxx Liabilities
//   3xxx Equity
//   4xxx Revenue
//   5xxx Expenses
//
// Normal balance: assets/expenses = debit; liabilities/equity/revenue = credit.

const ACCOUNTS = {
  // Assets
  '1000': { code: '1000', name: 'Cash on Hand', type: 'Asset', normalBalance: 'debit' },
  '1100': { code: '1100', name: 'Accounts Receivable', type: 'Asset', normalBalance: 'debit' },
  '1200': { code: '1200', name: 'Inventory', type: 'Asset', normalBalance: 'debit' },
  '1300': { code: '1300', name: 'Security Deposits Receivable', type: 'Asset', normalBalance: 'debit' },

  // Liabilities
  '2000': { code: '2000', name: 'Accounts Payable', type: 'Liability', normalBalance: 'credit' },
  '2100': { code: '2100', name: 'Customer Deposits', type: 'Liability', normalBalance: 'credit' },
  '2200': { code: '2200', name: 'Sales Tax Payable', type: 'Liability', normalBalance: 'credit' },

  // Equity
  '3000': { code: '3000', name: 'Retained Earnings', type: 'Equity', normalBalance: 'credit' },

  // Revenue
  '4000': { code: '4000', name: 'Sales Revenue', type: 'Revenue', normalBalance: 'credit' },
  '4100': { code: '4100', name: 'Service Revenue', type: 'Revenue', normalBalance: 'credit' },
  '4200': { code: '4200', name: 'Commission Income', type: 'Revenue', normalBalance: 'credit' },
  '4300': { code: '4300', name: 'Rental Income', type: 'Revenue', normalBalance: 'credit' },

  // Expenses
  '5000': { code: '5000', name: 'Cost of Goods Sold', type: 'Expense', normalBalance: 'debit' },
  '5100': { code: '5100', name: 'Fuel Expense', type: 'Expense', normalBalance: 'debit' },
  '5200': { code: '5200', name: 'Maintenance Expense', type: 'Expense', normalBalance: 'debit' },
  '5300': { code: '5300', name: 'Rent Expense', type: 'Expense', normalBalance: 'debit' },
  '5400': { code: '5400', name: 'Commission Expense', type: 'Expense', normalBalance: 'debit' },
};

function get(code) {
  return ACCOUNTS[String(code)] || null;
}

function isValid(code) {
  return String(code) in ACCOUNTS;
}

function normalBalance(code) {
  const acct = get(code);
  return acct ? acct.normalBalance : null;
}

function type(code) {
  const acct = get(code);
  return acct ? acct.type : null;
}

function all() {
  return Object.values(ACCOUNTS);
}

// Validate that a set of debit/credit lines balances: total debits = total credits.
// Lines: [{ account, debit, credit, description }]
function validateBalance(lines) {
  if (!Array.isArray(lines) || lines.length === 0) {
    return { ok: false, error: 'At least one journal line is required' };
  }

  let totalDebit = 0;
  let totalCredit = 0;

  for (const line of lines) {
    if (!line || typeof line !== 'object') {
      return { ok: false, error: 'Invalid journal line' };
    }
    if (!isValid(line.account)) {
      return { ok: false, error: `Invalid account code: ${line.account}` };
    }
    const debit = Number(line.debit || 0);
    const credit = Number(line.credit || 0);
    if (debit < 0 || credit < 0) {
      return { ok: false, error: 'Debit and credit amounts must be non-negative' };
    }
    if (debit > 0 && credit > 0) {
      return { ok: false, error: `Account ${line.account} cannot have both debit and credit` };
    }
    totalDebit += debit;
    totalCredit += credit;
  }

  const roundingTolerance = 0.01;
  if (Math.abs(totalDebit - totalCredit) > roundingTolerance) {
    return { ok: false, error: `Out of balance: debits=${totalDebit.toFixed(2)} credits=${totalCredit.toFixed(2)}` };
  }

  return { ok: true, totalDebit, totalCredit };
}

module.exports = {
  ACCOUNTS: Object.freeze(ACCOUNTS),
  get,
  isValid,
  normalBalance,
  type,
  all,
  validateBalance,
};
