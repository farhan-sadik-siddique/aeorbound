import { useState } from 'react';
import { db } from './lib/supabase';

export type Moment = { id: string; author_id: string; kind: string; body: string; tag: string; day: string; done: boolean };
type Props = {
  me: string; names: Record<string, string>; all: Moment[];
  add: (kind: string, body: string, extra?: { tag?: string; day?: string }) => void;
  tick: (id: string) => void; leave: () => void;
};

const today = () => new Date().toLocaleDateString('en-CA');
const gap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const pings = ['🤗 I need a hug', '💋 Sending a kiss', '🥺 Miss you', '🍫 Bring chocolate', '🌊 I’m overwhelmed', '🪫 Low battery'];
const questions = ['When did you first know you liked me?', 'What is a tiny thing I do that you love?', 'Where should we go someday?', 'What made you smile today?', 'Which memory of us would you replay?', 'What should we try together?', 'What do you need more of from me?', 'Describe our future home.'];

function Adder({ hint, dated, onAdd }: { hint: string; dated?: boolean; onAdd: (text: string, day: string) => void }) {
  const [text, setText] = useState('');
  const [day, setDay] = useState(today());
  return (
    <>
      <textarea rows={2} placeholder={hint} value={text} onChange={e => setText(e.target.value)} />
      {dated && <input type="date" value={day} onChange={e => setDay(e.target.value)} />}
      <button disabled={!text.trim()} onClick={() => { onAdd(text.trim(), day); setText(''); }}>Keep it</button>
    </>
  );
}

export function Home({ me, names, all, add }: Props) {
  const [seen, setSeen] = useState(localStorage.getItem('seen'));
  const since = all.find(m => m.kind === 'since')?.day;
  const ping = all.find(m => m.kind === 'ping' && m.author_id !== me);
  const helps = all.filter(m => m.kind === 'know' && m.tag === 'What helps me' && m.author_id !== me);
  const date = today();
  const q = questions[Math.abs(gap('2026-01-01', date)) % questions.length];
  const answers = all.filter(m => m.kind === 'answer' && m.tag === date);
  const next = all.filter(m => m.kind === 'day').map(m => {
    const y = Number(date.slice(0, 4));
    const d = y + m.day.slice(4);
    return { ...m, left: gap(date, d < date ? y + 1 + m.day.slice(4) : d) };
  }).sort((a, b) => a.left - b.left).slice(0, 3);
  return (
    <>
      {ping && ping.id !== seen && ping.day === date && (
        <div className="burst">
          <i>{ping.body.split(' ')[0]}</i>
          <p>{names[ping.author_id]}: {ping.body.slice(ping.body.indexOf(' '))}</p>
          {/overwhelmed|battery/.test(ping.body) && helps.map(h => <p key={h.id}>What helps: {h.body}</p>)}
          <button onClick={() => { localStorage.setItem('seen', ping.id); setSeen(ping.id); }}>I’m on it 💛</button>
        </div>
      )}
      <h1>{Object.values(names).join(' & ')}</h1>
      <div className="seal">
        {since ? <><b>{gap(since, date) + 1}</b><span>days of us</span></>
          : <label>Our first day<input type="date" onChange={e => e.target.value.length === 10 && e.target.value > '2000' && add('since', 'start', { day: e.target.value })} /></label>}
      </div>
      <section className="card"><h2>Send a spark</h2>
        <div className="row">{pings.map(p => <button key={p} onClick={() => add('ping', p, { day: date })}>{p}</button>)}</div>
      </section>
      <section className="card"><h2>Tonight’s question</h2><p>{q}</p>
        {answers.some(a => a.author_id === me)
          ? answers.map(a => <p key={a.id}><b>{names[a.author_id]}:</b> {a.body}</p>)
          : <Adder hint="Answer to unlock theirs" onAdd={t => add('answer', t, { tag: date, day: date })} />}
      </section>
      {next.length > 0 && <section className="card"><h2>Coming up</h2>
        {next.map(n => <p key={n.id}>✨ {n.body}: {n.left === 0 ? 'today!' : `${n.left} days`}</p>)}</section>}
    </>
  );
}

export function Play({ me, names, all, add, tick }: Props) {
  const [note, setNote] = useState('');
  const [spun, setSpun] = useState('');
  const jar = all.filter(m => m.kind === 'jar' && m.author_id !== me);
  const wishes = all.filter(m => m.kind === 'wish' && !m.done);
  return (
    <>
      <section className="card"><h2>🫙 Love jar</h2>
        <button disabled={!jar.length} onClick={() => setNote(pick(jar).body)}>Shake the jar ({jar.length})</button>
        <p>{note}</p><Adder hint="A reason I love you" onAdd={t => add('jar', t)} />
      </section>
      <section className="card"><h2>🎟️ Royal coupons</h2>
        {all.filter(m => m.kind === 'coupon').map(c => <div key={c.id} className="row">
          <span>{c.body} (from {names[c.author_id]})</span>
          {c.done ? <em>Redeemed</em> : c.author_id !== me && <button onClick={() => tick(c.id)}>Redeem</button>}
        </div>)}
        <Adder hint="One back massage…" onAdd={t => add('coupon', t)} />
      </section>
      <section className="card"><h2>🎡 Date wheel</h2>
        <button disabled={!wishes.length} onClick={() => setSpun(pick(wishes).body)}>Decide for us</button>
        <h2>{spun}</h2>
        {wishes.map(w => <div key={w.id} className="row"><span>{w.body}</span><button onClick={() => tick(w.id)}>Done it</button></div>)}
        <Adder hint="A date or dream to add" onAdd={t => add('wish', t)} />
      </section>
    </>
  );
}

export function Letters({ me, names, all, add }: Props) {
  return (
    <>
      <section className="card"><h2>Seal a letter</h2><p>Pick the day it opens for them.</p>
        <Adder dated hint="My love…" onAdd={(t, day) => add('letter', t, { day })} />
      </section>
      {all.filter(m => m.kind === 'letter').map(l => <article key={l.id} className="card">
        <h2>💌 {l.author_id === me ? 'From you' : `From ${names[l.author_id]}`}, {l.day}</h2><p>{l.body}</p>
      </article>)}
    </>
  );
}

export function Us({ names, all, add, leave }: Props) {
  const [topic, setTopic] = useState('What helps me');
  const starts = all.filter(m => m.kind === 'period').map(m => m.day).sort().reverse();
  return (
    <>
      <section className="card"><h2>Our special days</h2>
        <Adder dated hint="Anniversary, her birthday…" onAdd={(t, day) => add('day', t, { day })} />
      </section>
      <section className="card"><h2>Know me</h2>
        <select value={topic} onChange={e => setTopic(e.target.value)}>
          {['What helps me', 'Favourite food', 'Makes me feel loved', 'Please don’t'].map(t => <option key={t}>{t}</option>)}
        </select>
        <Adder hint="Tell them" onAdd={t => add('know', t, { tag: topic })} />
        {all.filter(m => m.kind === 'know').map(k => <p key={k.id}><b>{names[k.author_id]}, {k.tag}:</b> {k.body}</p>)}
      </section>
      <section className="card"><h2>🌙 Her cycle</h2>
        {starts[0] && <p>Day {gap(starts[0], today()) + 1} since the last period began ({starts[0]}).</p>}
        <label>Log a start date<input type="date" max={today()} onChange={e => e.target.value > '2020' && !starts.includes(e.target.value) && add('period', 'start', { day: e.target.value })} /></label>
      </section>
      <button onClick={leave}>Leave this space</button>
      <button onClick={() => db.auth.signOut()}>Sign out</button>
    </>
  );
}
