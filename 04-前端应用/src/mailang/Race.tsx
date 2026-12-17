import {useState,useMemo,useRef,useEffect} from 'react'
import type {Group} from './Drivers'
import {race,passes} from '../tracks/race'
import type {Layout} from '../tracks/sessions'
import type {Look} from './Appearance'
import {createTrack} from './scene'

const colors=['#4ca9ff','#ffa144','#53e4b5','#b49aff','#ff738c','#f4df71','#93faff','#ff93e5']
const stamp=(ms:number)=>new Date(ms).toISOString().slice(11,23)
export function Race({groups,layout,look,close,manage}:{groups:Group[];layout:Layout;look:Look;close:()=>void;manage:()=>void}){
 const host=useRef<HTMLDivElement>(null),engine=useRef<ReturnType<typeof createTrack>>()
 const [first,start]=useState(groups.map(()=>0)),[time,seek]=useState(0),[playing,play]=useState(false),[rate,speed]=useState(1),[target,focus]=useState(-2),[error,fail]=useState('')
 const grid=useMemo(()=>race(groups.map((g,i)=>({...g,first:first[i]}))),[groups,first])
 const events=useMemo(()=>grid.duration?passes(grid):[],[grid])
 const duration=grid.duration??0
 useEffect(()=>{
  if(!host.current)return
  try{engine.current=createTrack(host.current,fail,layout.track,true)}
  catch{fail('无法启动三维场景，请检查硬件加速。')}
  return ()=>engine.current?.dispose()
 },[layout])
 useEffect(()=>engine.current?.view(target===-2?'全景':target===-3?'俯视':'跟车'),[target])
 useEffect(()=>{
   if(!grid.duration)return
   engine.current?.multi(grid.state(time).map(({driver,index,run,time})=>{
    const color=colors[index%colors.length]
    return {name:driver.name,samples:run.item.samples,path:run.path,time,look:{...look,color,helmet:color,suit:color,marker:true,driver:true,closeUp:false,dof:false,enabled:true,effect:'细线',pixels:2.5,seconds:3}}
   }),target,false)
 },[grid,time,target,look])
 useEffect(()=>{
   if(!playing)return
   let id=0,t=performance.now()
   function tick(now:number){
    const dt=Math.max(0,(now-t)/1000);t=now
    seek(x=>Math.min(duration,x+dt*rate));id=requestAnimationFrame(tick)
   }
   id=requestAnimationFrame(tick);return ()=>cancelAnimationFrame(id)
 },[playing,duration,rate])
 useEffect(()=>{if(time>=duration)play(false)},[time,duration])
 const rows=grid.duration?grid.rank(time):[]
 return <section className="ml-studio duel" role="dialog" aria-label="比赛回放">
 <header className="ml-bar"><div><button onClick={close} aria-label="返回对比">‹</button><h1>{layout.track.name}</h1><small>比赛回放</small></div>
 <div className="ml-segments">{['俯视','全景','智能'].map((n,i)=><button key={n} aria-pressed={target===i-3} onClick={()=>focus(i-3)}>{n}</button>)}</div>
 <div><button onClick={()=>{close();manage()}}>车手管理</button></div></header>
 <main><section className="ml-track"><div className="ml-host" ref={host}/>{(grid.error||error)&&<div className="duel-error">{error||grid.error}</div>}</section>
 <div className="rh-panel"><header><h2>实时排名</h2><small>点车手跟随</small></header>
 {rows.map(({driver,meters,index,lap},i)=><button className="rh-standing" key={index} aria-pressed={target===index} onClick={()=>focus(index)}>
 <b style={{color:colors[index%colors.length]}}>P{i+1}　{driver.name}</b><span>第 {lap+1} 圈</span><span>{i?'距前 '+(rows[i-1].meters-meters).toFixed(1)+' m':'领先'}</span></button>)}
 <small>按已加载车手的累计沿程排名。请核对同场日期和各自第一个对应的比赛圈。</small>
 {groups.map(({driver,runs},i)=><div className="rh-grid" key={driver.id}><span>{driver.name}</span>
 <select aria-label={driver.name+' 起始圈'} value={first[i]} onChange={e=>{play(false);seek(0);start(first.map((f,j)=>i===j?+e.target.value:f))}}>
 {runs.map((r,k)=><option key={k} value={k}>L{r.item.lap.lapNum}　{stamp(r.item.lap.startT+driver.clock*1000)} UTC</option>)}</select></div>)}
 {grid.truncated&&<small>部分日志断圈，已截至首个断点。</small>}
 <header><h2>疑似超车</h2><small>按顺序变化估算</small></header>
 {!events.length&&<small>无持续超过 2 米的换位记录</small>}
 {events.map(({at,winner,other},i)=><button key={i} className="rh-standing" onClick={()=>{seek(Math.max(0,at-3));play(true)}}>{stamp(grid.start!+at*1000)}　{groups[winner].driver.name} 超过 {groups[other].driver.name}</button>)}
 </div>
 <section className="ml-log"><nav><button className="ml-config" disabled={!duration} onClick={()=>{if(time>=duration)seek(0);play(!playing)}}>{playing?'暂停':'播放'}</button>
 <select aria-label="比赛倍速" value={rate} onChange={e=>speed(+e.target.value)}>{[.25,.5,1,2,4,8].map(n=><option key={n} value={n}>{n}×</option>)}</select>
 <input aria-label="比赛进度" type="range" min={0} max={duration} step={.01} value={time} onChange={e=>seek(+e.target.value)}/>
 {grid.duration&&<b>{new Date(grid.start+time*1000).toISOString().replace('T',' ').slice(0,-1)} UTC</b>}</nav></section>
 </main></section>
}

