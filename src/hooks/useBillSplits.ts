import { useState, useEffect, useCallback } from 'react';
import { billSplitsService } from '../services/billSplits';
import type { BillSplit } from '../app/types';

export function useBillSplits() {
    const [splits, setSplits] = useState<BillSplit[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const fetchSplits = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            setSplits(await billSplitsService.getAll());
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to load bill splits');
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => { fetchSplits(); }, [fetchSplits]);

    const addSplit = async (split: Omit<BillSplit, 'id'>) => {
        const created = await billSplitsService.create(split);
        setSplits(prev => [created, ...prev].sort((a, b) => b.date.localeCompare(a.date)));
        return created;
    };

    const updateSplit = async (id: string, updates: Partial<Omit<BillSplit, 'id'>>) => {
        const prev = splits;
        setSplits(p => p.map(s => (s.id === id ? { ...s, ...updates } : s)));
        try {
            await billSplitsService.update(id, updates);
        } catch (err) {
            setSplits(prev);
            setError(err instanceof Error ? err.message : 'Unknown error');
            throw err;
        }
    };

    const deleteSplit = async (id: string) => {
        const prev = splits;
        setSplits(p => p.filter(s => s.id !== id));
        try {
            await billSplitsService.delete(id);
        } catch (err) {
            setSplits(prev);
            setError(err instanceof Error ? err.message : 'Unknown error');
            throw err;
        }
    };

    return { splits, loading, error, refetch: fetchSplits, addSplit, updateSplit, deleteSplit };
}
