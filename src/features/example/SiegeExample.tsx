import { useMemo, useState } from 'react';
import { siegeModel, siegeScan } from './siege';
import s from './siege.module.css';

export default function SiegeExample({onEnter}: {onEnter: () => void}) {
  const [hp, setHp] = useState(9);
  const [attack, setAttack] = useState(8);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const rows = useMemo(() => siegeScan(attack), [attack]);
  const current = rows[hp-1]!;
  const first = rows.find(r => r.gain > 0)!;
  const before = rows[first.hp-2]!;
  const signed = (n: number) => n > 0 ? '+' + n : String(n);

  async function edit() {
    setLoading(true);
    setError('');
    try {
      const {initPersistence, importProjectFromText} = await import('@/platform/storage/autosave');
      const {useUiStore} = await import('@/stores/uiStore');
      await initPersistence();
      await importProjectFromText(JSON.stringify(siegeModel(attack,hp)));
      useUiStore.getState().setActiveTab('compare');
      onEnter();
    } catch (e) {
      setError(e instanceof Error ? e.message : '打开模型失败，请重试');
      setLoading(false);
    }
  }

  return <main className={s.page}>
    <header className={s.nav}>
      <strong><span aria-hidden="true">i</span> iseemath</strong>
      <button disabled={loading} onClick={onEnter}>进入工作台　→</button>
    </header>
    <section className={s.panel}>
      <div className={s.numbers} aria-live="polite">
        <div><span>原地攻击伤害</span><strong className={s.gold}>{current.stand}</strong></div>
        <div><span>侧移让路伤害</span><strong className={s.mint}>{current.move}</strong></div>
        <div><span>拆塔伤害差</span><strong>{signed(current.gain)}</strong></div>
        <div><span>英雄生命差</span><strong>{signed(current.saved)}</strong></div>
      </div>
      <div className={s.split}>
        <div className={s.figure}>
          <div className={s.legend}><h2>两回合拆塔伤害</h2><span>侧移让路</span><span>原地攻击</span></div>
          <div className={s.plot} aria-label="小兵生命与拆塔伤害">
            {[0,3,6,9,12,15].map(tick =>
              <div key={tick} className={s.grid} style={{bottom: tick/15*100+'%'}}><small>{tick}</small></div>)}
            {rows.map(row => <button key={row.hp} aria-pressed={hp===row.hp}
              aria-label={'小兵生命 '+row.hp+'，侧移让路 '+row.move+'，原地攻击 '+row.stand}
              onClick={()=>setHp(row.hp)}>
              <i style={{height:row.move/15*100+'%'}}/>
              <b>{row.hp}</b>
            </button>)}
            <div className={s.line} style={{bottom: current.stand/15*100+'%'}}/>
          </div>
          <p className={s.axis}>小兵生命</p>
        </div>
        <div className={s.inputs}>
          <label>小兵生命 <output>{hp}</output>
            <input type="range" aria-label="小兵生命" min={1} max={16} value={hp} onChange={e=>setHp(+e.target.value)}/>
          </label>
          <label>外塔攻击 <output>{attack}</output>
            <input type="range" aria-label="外塔攻击" min={4} max={12} value={attack} onChange={e=>setAttack(+e.target.value)}/>
          </label>
          <div className={s.result}>
            <div><span>小兵剩余生命</span><span>存活所需生命</span></div>
            <div><strong>{current.survivor}</strong><strong>{first.hp}</strong></div>
          </div>
          <div className={s.presets}>
            {[before, first].map(row =>
              <button key={row.hp} aria-pressed={hp===row.hp} onClick={()=>setHp(row.hp)}>
                小兵生命 {row.hp}
              </button>
            )}
          </div>
        </div>
      </div>
      <div className={s.bottom}>
        <button onClick={()=>{setAttack(8);setHp(9);}}>恢复默认</button>
        <button className={s.primary} disabled={loading} onClick={edit}>{loading?'正在载入…':'新建分析　→'}</button>
      </div>
      {error && <p role="alert">{error}</p>}
    </section>
  </main>;
}
