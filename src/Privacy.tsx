import { useEffect, useState } from 'react';
import { db, field } from './lib/supabase';

const names: Record<string, string> = { manual: 'Manual', right_now: 'Right Now signals', checkins: 'Check-ins', cycle: 'Cycle' };

export default function Privacy({ me }: { me: string }) {
  const [levels, setLevels] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState('');
  useEffect(() => {
    db.from('sharing_permissions').select('category, level').eq('owner_id', me).then(r => {
      setLevels(Object.fromEntries((r.data ?? []).map(p => [p.category, p.level])));
      setMsg(r.error?.message ?? '');
    });
  }, [me]);
  async function change(category: string, level: string) {
    const { error } = await db.from('sharing_permissions').update({ level }).eq('owner_id', me).eq('category', category);
    if (error) return setMsg(error.message);
    setLevels(l => ({ ...l, [category]: level }));
    setMsg('Saved');
  }
  async function leave() {
    if (!window.confirm('Leave this space? Sharing turns off for both of you.')) return;
    const { error } = await db.rpc('leave_couple_space');
    setMsg(error?.message ?? 'You have left the space');
    if (!error) setLevels({ manual: 'private', right_now: 'private', checkins: 'private', cycle: 'private' });
  }
  return (
    <div className="space-y-4">
      <h2 className="font-serif text-3xl">What your partner can see</h2>
      {Object.entries(names).map(([key, label]) => (
        <label key={key} className="block font-semibold">{label}
          <select className={field + ' mt-1 font-normal'} value={levels[key] ?? 'private'} onChange={e => change(key, e.target.value)}>
            <option value="private">Private</option>
            {key === 'cycle' && <option value="summary">Summary only</option>}
            <option value="full">Shared</option>
          </select>
        </label>
      ))}
      <p role="status">{msg}</p>
      <button className="block py-2 text-red-700 underline" onClick={leave}>Leave couple space</button>
      <button className="block py-2 underline" onClick={() => db.auth.signOut()}>Sign out</button>
    </div>
  );
}
