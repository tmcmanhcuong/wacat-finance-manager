import { transactionsService } from './transactions';
import { accountsService } from './accounts';

/**
 * Record money going into or out of an account: creates a transaction and
 * updates that account's balance. Returns the account's new balance.
 */
export async function recordMoneyMove(move: {
    direction: 'in' | 'out';
    amount: number;
    category: string;
    date: string;
    accountId: string;
    description?: string;
}): Promise<number | undefined> {
    if (!(move.amount > 0)) return undefined;

    await transactionsService.create({
        type: move.direction === 'in' ? 'income' : 'expense',
        amount: move.amount,
        category: move.category,
        date: move.date,
        accountId: move.accountId,
        description: move.description,
    });

    const accounts = await accountsService.getAll();
    const account = accounts.find(a => a.id === move.accountId);
    if (!account) return undefined;
    const newBalance = Number(account.balance) + (move.direction === 'in' ? move.amount : -move.amount);
    await accountsService.updateBalance(move.accountId, newBalance);
    return newBalance;
}
