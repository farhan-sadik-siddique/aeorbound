import { useEffect, useState } from 'react';
import { db, btn, field } from './lib/supabase';

type Section = { id: string; owner_id: string; title: string; items: string[]; is_shared: boolean };

function Mine({ s }: { s: Section }) {
  const [text, setText] = useState(s.items.join('\n'));
  const [shared, setShared] = useState(s.is_shared);
  const [status, setStatus] = useState('');
  async function save() {
    const items = text.split('\n').map(x => x.trim()).filter(Boolean);
    const { error } = await db.from('partner_manuals')
      .update({ items, is_shared: shared, updated_at: new Date().toISOString() }).eq('id', s.id);
    setStatus(error?.message ?? 'Saved');
  }
  return (
    <section className={'space-y-2 border-l-4 pl-3 ' + (shared ? 'border-[#f2b63c]' : 'border-stone-300')}>
      <h3 className="font-semibold">{s.title}</h3>
      <textarea className={field} rows={3} placeholder="One per line" value={text} onChange={e => { setText(e.target.value); setStatus(''); }} />
      <label className="flex gap-2"><input type="checkbox" checked={shared} onChange={e => { setShared(e.target.checked); setStatus(''); }} />Share this section</label>
      <button className={btn} onClick={save}>Save section</button> <span role="status">{status}</span>
    </section>
  );
}

export default function Manuals({ me }: { me: string }) {
  const [rows, setRows] = useState<Section[]>([]);
  const [error, setError] = useState('');
  useEffect(() => {
    db.from('partner_manuals').select('*').order('section_key').then(r => {
      setRows(r.data ?? []);
      setError(r.error?.message ?? '');
    });
  }, []);
  const theirs = rows.filter(r => r.owner_id !== me && r.items.length);
  return (
    <div className="space-y-6">
      {error && <p role="alert" className="text-red-700">{error}</p>}
      <h2 className="font-serif text-3xl">Their manual</h2>
      {theirs.length === 0 && <p>Nothing shared with you yet.</p>}
      {theirs.map(s => (
        <section key={s.id}>
          <h3 className="font-semibold">{s.title}</h3>
          <ul className="list-disc pl-5">{s.items.map((i, n) => <li key={n}>{i}</li>)}</ul>
        </section>
      ))}
      <h2 className="font-serif text-3xl">Your manual</h2>
      <p>Your partner sees a section only if it is ticked and Manual is shared under Privacy.</p>
      {rows.filter(r => r.owner_id === me).map(s => <Mine key={s.id} s={s} />)}
    </div>
  );
}
