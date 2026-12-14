import { supabase } from '../lib/supabase';
import type { BillSplit } from '../app/types';

const mapSplit = (row: any): BillSplit => ({
    id: row.id,
    title: row.title,
    date: row.date,
    totalAmount: Number(row.total_amount),
    myShare: Number(row.my_share),
    participants: row.participants ?? [],
    note: row.note ?? undefined,
    accountId: row.account_id ?? undefined,
    myCategory: row.my_category ?? undefined,
});

const toRow = (s: Partial<Omit<BillSplit, 'id'>>) => {
    const row: Record<string, unknown> = {};
    if (s.title !== undefined) row.title = s.title;
    if (s.date !== undefined) row.date = s.date;
    if (s.totalAmount !== undefined) row.total_amount = s.totalAmount;
    if (s.myShare !== undefined) row.my_share = s.myShare;
    if (s.participants !== undefined) row.participants = s.participants;
    if (s.note !== undefined) row.note = s.note || null;
    if (s.accountId !== undefined) row.account_id = s.accountId || null;
    if (s.myCategory !== undefined) row.my_category = s.myCategory || null;
    return row;
};

export const billSplitsService = {
    async getAll(): Promise<BillSplit[]> {
        const { data, error } = await supabase
            .from('bill_splits')
            .select('*')
            .order('date', { ascending: false });
        if (error) throw error;
        return (data ?? []).map(mapSplit);
    },

    async create(split: Omit<BillSplit, 'id'>): Promise<BillSplit> {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) throw new Error('Not authenticated');
        const { data, error } = await supabase
            .from('bill_splits')
            .insert({ user_id: user.id, ...toRow(split) })
            .select()
            .single();
        if (error) throw error;
        return mapSplit(data);
    },

    async update(id: string, updates: Partial<Omit<BillSplit, 'id'>>): Promise<void> {
        const { error } = await supabase.from('bill_splits').update(toRow(updates)).eq('id', id);
        if (error) throw error;
    },

    async delete(id: string): Promise<void> {
        const { error } = await supabase.from('bill_splits').delete().eq('id', id);
        if (error) throw error;
    },
};
