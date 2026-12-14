import { useMemo, useState, type ChangeEvent } from 'react';
import { motion } from 'motion/react';
import { Plus, Trash2, Users, Loader2, Check, X, Divide, Pencil, Receipt, Wallet, UserRound } from 'lucide-react';
import { Card } from '@/app/components/ui/card';
import { Button } from '@/app/components/ui/button';
import { Input } from '@/app/components/ui/input';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/app/components/ui/select';
import { formatCurrency, getLocalISODate, NON_STAT_CATEGORIES } from '../store';
import { useAccounts } from '../../hooks/useAccounts';
import { useCategories } from '../../hooks/useCategories';
import { recordMoneyMove } from '../../services/cashflow';
import { useBillSplits } from '../../hooks/useBillSplits';
import type { BillSplit, SplitParticipant } from '../types';

type DraftParticipant = { id: string; name: string; amount: string; paid: boolean; paidDate?: string };

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2));
const emptyParticipant = (): DraftParticipant => ({ id: newId(), name: '', amount: '', paid: false });

export function Splits() {
  const { splits, loading, error, addSplit, updateSplit, deleteSplit } = useBillSplits();
  const { accounts } = useAccounts();
  const { categories } = useCategories();
  const expenseCategories = categories.filter(c => c.type === 'expense' && !NON_STAT_CATEGORIES.has(c.id));
  const [payAccount, setPayAccount] = useState('');
  const [myCategory, setMyCategory] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(getLocalISODate());
  const [total, setTotal] = useState('');
  const [note, setNote] = useState('');
  const [includeMe, setIncludeMe] = useState(true);
  const [participants, setParticipants] = useState<DraftParticipant[]>([emptyParticipant()]);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [filter, setFilter] = useState<'open' | 'settled' | 'all'>('open');

  const totalNum = Number(total) || 0;
  const othersSum = participants.reduce((s, p) => s + (Number(p.amount) || 0), 0);
  const myShare = totalNum - othersSum;

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setDate(getLocalISODate());
    setTotal('');
    setNote('');
    setIncludeMe(true);
    setParticipants([emptyParticipant()]);
    setPayAccount('');
    setMyCategory('');
    setFormError(null);
  };

  const openAdd = () => { resetForm(); setShowForm(true); };

  const openEdit = (s: BillSplit) => {
    setEditingId(s.id);
    setTitle(s.title);
    setDate(s.date);
    setTotal(String(s.totalAmount));
    setNote(s.note ?? '');
    setIncludeMe(s.myShare > 0);
    setParticipants(s.participants.map(p => ({ ...p, amount: String(p.amount) })));
    setPayAccount(s.accountId ?? 'none');
    setMyCategory(s.myCategory ?? '');
    setFormError(null);
    setShowForm(true);
  };

  const splitEvenly = () => {
    const named = participants.filter(p => p.name.trim());
    const heads = named.length + (includeMe ? 1 : 0);
    if (!totalNum || heads === 0) return;
    const each = Math.round(totalNum / heads);
    // Rounding remainder goes to me (or the first person if I'm not included)
    setParticipants(prev => {
      const next = prev.map(p => (p.name.trim() ? { ...p, amount: String(each) } : p));
      if (!includeMe) {
        const diff = totalNum - each * named.length;
        const first = next.findIndex(p => p.name.trim());
        if (first >= 0) next[first] = { ...next[first], amount: String(each + diff) };
      }
      return next;
    });
  };

  const updateDraft = (id: string, patch: Partial<DraftParticipant>) =>
    setParticipants(prev => prev.map(p => (p.id === id ? { ...p, ...patch } : p)));

  const handleSubmit = async () => {
    const cleaned: SplitParticipant[] = participants
      .filter(p => p.name.trim())
      .map(p => ({ id: p.id, name: p.name.trim(), amount: Number(p.amount) || 0, paid: p.paid, paidDate: p.paidDate }));

    if (!title.trim()) return setFormError('Title is required');
    if (totalNum <= 0) return setFormError('Total amount must be greater than 0');
    if (cleaned.length === 0) return setFormError('Add at least one person');
    if (cleaned.some(p => p.amount <= 0)) return setFormError('Each person needs an amount > 0');
    if (myShare < 0) return setFormError('Shares add up to more than the total');
    if (!editingId && !payAccount) return setFormError('Choose the account you paid from');
    const linked = !editingId && payAccount !== 'none';
    if (linked && myShare > 0 && !myCategory) return setFormError('Choose a category for your share');

    setSubmitting(true);
    setFormError(null);
    try {
      const payload = { title: title.trim(), date, totalAmount: totalNum, myShare, participants: cleaned, note: note.trim() };
      if (editingId) {
        // Editing never moves money again; only the tracking record changes
        await updateSplit(editingId, payload);
      } else {
        await addSplit({ ...payload, accountId: linked ? payAccount : undefined, myCategory: linked ? myCategory : undefined });
        if (linked) {
          const label = title.trim();
          // My own share is a real expense
          await recordMoneyMove({ direction: 'out', amount: myShare, category: myCategory, date, accountId: payAccount, description: `${label} (my share)` });
          // The part I fronted for people who haven't paid yet is not
          const advanced = cleaned.filter(p => !p.paid).reduce((a, p) => a + p.amount, 0);
          await recordMoneyMove({ direction: 'out', amount: advanced, category: 'split-advance', date, accountId: payAccount, description: `${label} (paid for others)` });
        }
      }
      setShowForm(false);
      resetForm();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save');
    } finally {
      setSubmitting(false);
    }
  };

  const [busy, setBusy] = useState<string | null>(null);

  const togglePaid = async (s: BillSplit, pid: string) => {
    const person = s.participants.find(p => p.id === pid);
    if (!person || busy) return;
    const today = getLocalISODate();
    const next = s.participants.map(p =>
      p.id === pid ? { ...p, paid: !p.paid, paidDate: !p.paid ? today : undefined } : p
    );
    setBusy(s.id);
    setActionError(null);
    try {
      await updateSplit(s.id, { participants: next });
      if (s.accountId) {
        await recordMoneyMove({
          direction: person.paid ? 'out' : 'in', // unticking reverses the payback
          amount: person.amount,
          category: 'split-reimburse',
          date: today,
          accountId: s.accountId,
          description: `${s.title} - ${person.name}${person.paid ? ' (undo payback)' : ' paid back'}`,
        });
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update');
    } finally {
      setBusy(null);
    }
  };

  const markAllPaid = async (s: BillSplit) => {
    if (busy) return;
    const today = getLocalISODate();
    const unpaid = s.participants.filter(p => !p.paid);
    setBusy(s.id);
    setActionError(null);
    try {
      await updateSplit(s.id, { participants: s.participants.map(p => (p.paid ? p : { ...p, paid: true, paidDate: today })) });
      if (s.accountId) {
        for (const p of unpaid) {
          await recordMoneyMove({ direction: 'in', amount: p.amount, category: 'split-reimburse', date: today, accountId: s.accountId, description: `${s.title} - ${p.name} paid back` });
        }
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to update');
    } finally {
      setBusy(null);
    }
  };

  const editingSplit = editingId ? splits.find(x => x.id === editingId) : undefined;
  const editingLinked = !!editingSplit?.accountId;

  const handleDelete = (s: BillSplit) => {
    if (confirm(`Delete "${s.title}"?`)) deleteSplit(s.id).catch(() => {});
  };

  // Summary
  const summary = useMemo(() => {
    let outstanding = 0;
    let collected = 0;
    let myTotal = 0;
    const byPerson = new Map<string, number>();
    for (const s of splits) {
      myTotal += s.myShare;
      for (const p of s.participants) {
        if (p.paid) collected += p.amount;
        else {
          outstanding += p.amount;
          const key = p.name.trim();
          byPerson.set(key, (byPerson.get(key) ?? 0) + p.amount);
        }
      }
    }
    const people = [...byPerson.entries()].sort((a, b) => b[1] - a[1]);
    return { outstanding, collected, myTotal, people };
  }, [splits]);

  const isSettled = (s: BillSplit) => s.participants.every(p => p.paid);
  const visible = splits.filter(s => (filter === 'all' ? true : filter === 'settled' ? isSettled(s) : !isSettled(s)));

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <Loader2 size={40} className="text-primary animate-spin" />
      </div>
    );
  }

  return (
    <div className="max-w-[1600px] mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-foreground text-3xl mb-2">Split Bills</h1>
          <p className="text-muted-foreground">Bills you paid for the group — track who still owes you</p>
        </div>
        <Button onClick={openAdd}>
          <Plus size={20} className="inline mr-2" />
          New Bill
        </Button>
      </div>

      {error && (
        <Card className="p-4 mb-6 text-destructive text-sm">
          {error}
          {error.includes('bill_splits') && ' — run supabase/migrations/20261207_bill_splits.sql in Supabase first.'}
        </Card>
      )}

      {actionError && <Card className="p-4 mb-6 text-destructive text-sm">{actionError}</Card>}

      {/* Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
        <Card className="p-6">
          <p className="text-muted-foreground text-sm mb-2">Still owed to you</p>
          <p className="text-3xl text-destructive">{formatCurrency(summary.outstanding)}</p>
        </Card>
        <Card className="p-6">
          <p className="text-muted-foreground text-sm mb-2">Collected back</p>
          <p className="text-3xl text-[#4ECDC4]">{formatCurrency(summary.collected)}</p>
        </Card>
        <Card className="p-6">
          <p className="text-muted-foreground text-sm mb-2">Your own share (all bills)</p>
          <p className="text-3xl text-foreground">{formatCurrency(summary.myTotal)}</p>
        </Card>
      </div>

      {/* Form */}
      {showForm && (
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="mb-8">
          <Card className="p-6">
            <h3 className="text-foreground text-xl mb-6">{editingId ? 'Edit Bill' : 'New Bill'}</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
              <div>
                <label className="block text-foreground mb-2">Title</label>
                <Input placeholder="Dinner, Da Lat trip..." value={title} onChange={(e: ChangeEvent<HTMLInputElement>) => setTitle(e.target.value)} />
              </div>
              <div>
                <label className="block text-foreground mb-2">Date</label>
                <Input type="date" value={date} onChange={(e: ChangeEvent<HTMLInputElement>) => setDate(e.target.value)} />
              </div>
              <div>
                <label className="block text-foreground mb-2">Total you paid (VND)</label>
                <Input type="number" placeholder="0" value={total} onChange={(e: ChangeEvent<HTMLInputElement>) => setTotal(e.target.value)} />
              </div>
            </div>

            {!editingId ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                <div>
                  <label className="block text-foreground mb-2">Paid from account</label>
                  <Select value={payAccount} onValueChange={setPayAccount}>
                    <SelectTrigger><SelectValue placeholder="Select Account" /></SelectTrigger>
                    <SelectContent>
                      {accounts.map(a => (
                        <SelectItem key={a.id} value={a.id}>{a.name} - {formatCurrency(a.balance)}</SelectItem>
                      ))}
                      <SelectItem value="none">Don't record (tracking only)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {payAccount && payAccount !== 'none' && (
                  <div>
                    <label className="block text-foreground mb-2">Category for your share</label>
                    <Select value={myCategory} onValueChange={setMyCategory}>
                      <SelectTrigger><SelectValue placeholder="Select Category" /></SelectTrigger>
                      <SelectContent>
                        {expenseCategories.map(c => (
                          <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-muted-foreground text-sm mb-6">
                {editingLinked
                  ? 'Editing only changes the record. Balances and transactions are not adjusted; tick people as paid on the bill card instead.'
                  : 'This bill is tracking only (not linked to an account).'}
              </p>
            )}

            <div className="flex items-center justify-between mb-3">
              <label className="text-foreground">People who owe you</label>
              <div className="flex items-center gap-4">
                <label className="flex items-center gap-2 text-sm text-muted-foreground cursor-pointer">
                  <input type="checkbox" checked={includeMe} onChange={e => setIncludeMe(e.target.checked)} />
                  I also have a share
                </label>
                <Button variant="outline" size="sm" onClick={splitEvenly}>
                  <Divide size={16} className="mr-1" /> Split evenly
                </Button>
              </div>
            </div>

            <div className="space-y-3 mb-4">
              {participants.map(p => (
                <div key={p.id} className="flex items-center gap-3">
                  <Input className="flex-1" placeholder="Name" value={p.name} onChange={(e: ChangeEvent<HTMLInputElement>) => updateDraft(p.id, { name: e.target.value })} />
                  <Input className="w-48" type="number" placeholder="Amount" value={p.amount} onChange={(e: ChangeEvent<HTMLInputElement>) => updateDraft(p.id, { amount: e.target.value })} />
                  <label className={`flex items-center gap-1 text-sm text-muted-foreground w-20 ${editingLinked ? 'opacity-50' : ''}`}>
                    <input type="checkbox" disabled={editingLinked} checked={p.paid} onChange={e => updateDraft(p.id, { paid: e.target.checked, paidDate: e.target.checked ? getLocalISODate() : undefined })} />
                    Paid
                  </label>
                  <button
                    className="text-muted-foreground hover:text-destructive p-2"
                    onClick={() => setParticipants(prev => (prev.length > 1 ? prev.filter(x => x.id !== p.id) : prev))}
                  >
                    <X size={18} />
                  </button>
                </div>
              ))}
            </div>
            <Button variant="ghost" size="sm" onClick={() => setParticipants(prev => [...prev, emptyParticipant()])}>
              <Plus size={16} className="mr-1" /> Add person
            </Button>

            <div className="mt-6 p-4 rounded-lg bg-muted flex flex-wrap gap-6 text-sm">
              <span className="text-muted-foreground">Others: <span className="text-foreground">{formatCurrency(othersSum)}</span></span>
              <span className="text-muted-foreground">
                Your share: <span className={myShare < 0 ? 'text-destructive' : 'text-foreground'}>{formatCurrency(myShare)}</span>
              </span>
              {!editingId && payAccount && payAccount !== 'none' && totalNum > 0 && (
                <span className="text-muted-foreground w-full">
                  Will deduct {formatCurrency(totalNum - participants.filter(p => p.paid).reduce((a, p) => a + (Number(p.amount) || 0), 0))} from the account. Only your share counts as expense.
                </span>
              )}
            </div>

            <div className="mt-4">
              <label className="block text-foreground mb-2">Note</label>
              <Input placeholder="Optional" value={note} onChange={(e: ChangeEvent<HTMLInputElement>) => setNote(e.target.value)} />
            </div>

            {formError && <p className="text-destructive text-sm mt-4">{formError}</p>}

            <div className="flex gap-3 mt-6">
              <Button onClick={handleSubmit} disabled={submitting}>
                {submitting && <Loader2 size={16} className="mr-2 animate-spin" />}
                {editingId ? 'Save' : 'Create'}
              </Button>
              <Button variant="outline" onClick={() => { setShowForm(false); resetForm(); }}>Cancel</Button>
            </div>
          </Card>
        </motion.div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Bills */}
        <div className="xl:col-span-2 space-y-4">
          <div className="flex gap-2">
            {(['open', 'settled', 'all'] as const).map(f => (
              <Button key={f} size="sm" variant={filter === f ? 'default' : 'outline'} onClick={() => setFilter(f)}>
                {f === 'open' ? 'Unsettled' : f === 'settled' ? 'Settled' : 'All'}
              </Button>
            ))}
          </div>

          {visible.length === 0 && (
            <Card className="p-10 text-center text-muted-foreground">
              <Receipt className="mx-auto mb-3" size={32} />
              No bills here yet.
            </Card>
          )}

          {visible.map(s => {
            const paidCount = s.participants.filter(p => p.paid).length;
            const owed = s.participants.filter(p => !p.paid).reduce((a, p) => a + p.amount, 0);
            return (
              <Card key={s.id} className="p-6">
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <h3 className="text-foreground text-lg">{s.title}</h3>
                    <p className="text-muted-foreground text-sm">
                      {new Date(s.date + 'T00:00:00').toLocaleDateString('vi-VN')} · Total {formatCurrency(s.totalAmount)} · Your share {formatCurrency(s.myShare)}
                    </p>
                    {s.note && <p className="text-muted-foreground text-sm mt-1">{s.note}</p>}
                    <p className="text-muted-foreground text-xs mt-1">
                      {s.accountId
                        ? `Paid from ${accounts.find(a => a.id === s.accountId)?.name ?? 'account'} · paybacks go back there`
                        : 'Tracking only'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    {owed > 0 && (
                      <Button size="sm" variant="outline" onClick={() => markAllPaid(s)}>
                        <Check size={14} className="mr-1" /> All paid
                      </Button>
                    )}
                    <button className="p-2 text-muted-foreground hover:text-foreground" onClick={() => openEdit(s)}><Pencil size={16} /></button>
                    <button className="p-2 text-muted-foreground hover:text-destructive" onClick={() => handleDelete(s)}><Trash2 size={16} /></button>
                  </div>
                </div>

                <div className="h-2 bg-muted rounded-full overflow-hidden mb-4">
                  <div className="h-full bg-[#4ECDC4]" style={{ width: `${(paidCount / Math.max(1, s.participants.length)) * 100}%` }} />
                </div>

                <div className="space-y-2">
                  {s.participants.map(p => (
                    <button
                      key={p.id}
                      onClick={() => togglePaid(s, p.id)}
                      disabled={busy === s.id}
                      className="w-full flex items-center justify-between px-4 py-3 rounded-lg bg-muted/50 hover:bg-muted transition-colors text-left"
                    >
                      <span className="flex items-center gap-3">
                        <span className={`w-6 h-6 rounded-full flex items-center justify-center border ${p.paid ? 'bg-[#4ECDC4] border-[#4ECDC4] text-white' : 'border-muted-foreground/40'}`}>
                          {p.paid && <Check size={14} />}
                        </span>
                        <span className={p.paid ? 'text-muted-foreground line-through' : 'text-foreground'}>{p.name}</span>
                        {p.paid && p.paidDate && (
                          <span className="text-xs text-muted-foreground">paid {new Date(p.paidDate + 'T00:00:00').toLocaleDateString('vi-VN')}</span>
                        )}
                      </span>
                      <span className={p.paid ? 'text-muted-foreground' : 'text-destructive'}>{formatCurrency(p.amount)}</span>
                    </button>
                  ))}
                </div>

                <p className="text-sm text-muted-foreground mt-4">
                  {paidCount}/{s.participants.length} paid{owed > 0 && <> · <span className="text-destructive">{formatCurrency(owed)}</span> left</>}
                </p>
              </Card>
            );
          })}
        </div>

        {/* Who owes me */}
        <Card className="p-6 h-fit">
          <h3 className="text-foreground text-lg mb-4 flex items-center gap-2"><Users size={18} /> Who owes you</h3>
          {summary.people.length === 0 ? (
            <p className="text-muted-foreground text-sm flex items-center gap-2"><Wallet size={16} /> Everyone is settled up.</p>
          ) : (
            <div className="space-y-3">
              {summary.people.map(([name, amt]) => (
                <div key={name} className="flex items-center justify-between">
                  <span className="flex items-center gap-2 text-foreground"><UserRound size={16} className="text-muted-foreground" />{name}</span>
                  <span className="text-destructive">{formatCurrency(amt)}</span>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
