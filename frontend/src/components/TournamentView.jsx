import React, {useState} from 'react'

function uid(){ return Date.now().toString(36) + Math.random().toString(36).slice(2,6) }

function generateRoundRobin(teams){
  const list = teams.slice(); if(list.length < 2) return []
  if(list.length % 2 === 1) list.push({id:'bye', name:'BYE'})
  const m = list.length; const rounds = []
  for(let r=0;r<m-1;r++){
    for(let i=0;i<m/2;i++){ const a=list[i], b=list[m-1-i]; if(a.id!=='bye' && b.id!=='bye') rounds.push({id:uid(), home:a.id, away:b.id, round:r+1, played:false}) }
    list.splice(1,0,list.pop())
  }
  return rounds
}

function generateKnockout(teams){
  const slots = teams.slice(); const n = slots.length
  const nextPow2 = Math.pow(2, Math.ceil(Math.log2(n))); const byes = nextPow2 - n
  for(let i=0;i<byes;i++) slots.push({id:'bye-'+i,name:'BYE'})
  const m=slots.length; const matches = []
  for(let i=0;i<m/2;i++){ const a=slots[i], b=slots[m-1-i]; matches.push({id:uid(), home:a.id, away:b.id, round:1, played:false}) }
  return matches
}

import axios from 'axios'
export default function TournamentView({tournament, onUpdate, backend, token, onLocalUpdate}){
  const [t, setT] = useState(tournament)
  React.useEffect(()=> setT(tournament),[tournament])

  const computeStandings = () => {
    const map = Object.fromEntries(t.teams.map(x=>[x.id, {id:x.id,name:x.name,played:0,win:0,draw:0,loss:0,gf:0,ga:0,points:0}]))
    t.fixtures.forEach(f=>{ if(!f.played) return; const a=map[f.home], b=map[f.away]; if(!a||!b) return; a.played++; b.played++; a.gf+=f.scoreHome; a.ga+=f.scoreAway; b.gf+=f.scoreAway; b.ga+=f.scoreHome; if(f.scoreHome>f.scoreAway){ a.win++; a.points+=3; b.loss++ } else if(f.scoreHome<f.scoreAway){ b.win++; b.points+=3; a.loss++ } else { a.draw++; b.draw++; a.points++; b.points++ } })
    return Object.values(map).sort((x,y)=>(y.points-x.points)||((y.gf-y.ga)-(x.gf-x.ga))|| (y.gf-x.gf))
  }

  const saveScore = async (fid,h,a)=>{
    // try server if available
    if(backend && token){
      try{
        await axios.post(`${backend}/api/tournaments/${t.id}/result`, {fixtureId: fid, scoreHome: h, scoreAway: a}, {headers:{Authorization:`Bearer ${token}`}})
        // reload from server
        const res = await axios.get(`${backend}/api/tournaments/${t.id}`, {headers:{Authorization:`Bearer ${token}`}})
        onLocalUpdate(res.data.payload)
        setT(res.data.payload)
        return
      }catch(e){ alert('Server save failed: '+(e.response?.data?.error||e.message)) }
    }
    const fidx = t.fixtures.findIndex(x=>x.id===fid); if(fidx===-1) return
    const copy = {...t}; copy.fixtures = copy.fixtures.slice(); copy.fixtures[fidx] = {...copy.fixtures[fidx], scoreHome:h, scoreAway:a, played:true}; setT(copy); onUpdate(copy)
  }

  const regenerate = async ()=>{
    if(backend && token){
      try{
        const res = await axios.post(`${backend}/api/tournaments/${t.id}/regenerate`, {}, {headers:{Authorization:`Bearer ${token}`}})
        // fetch updated tournament
        const res2 = await axios.get(`${backend}/api/tournaments/${t.id}`, {headers:{Authorization:`Bearer ${token}`}})
        onLocalUpdate(res2.data.payload)
        setT(res2.data.payload)
        return
      }catch(e){ alert('Server regenerate failed: '+(e.response?.data?.error||e.message)); return }
    }
    const copy = {...t}
    if(copy.type==='round-robin') copy.fixtures = generateRoundRobin(copy.teams)
    else copy.fixtures = generateKnockout(copy.teams)
    setT(copy); onUpdate(copy)
  }

  const exportCSV = ()=>{
    const rows = ['round,home,away,score']
    t.fixtures.forEach(f=>{ const h=(t.teams.find(x=>x.id===f.home)||{name:f.home}).name; const a=(t.teams.find(x=>x.id===f.away)||{name:f.away}).name; const s=f.played?`${f.scoreHome}-${f.scoreAway}`:''; rows.push(`${f.round||''},"${h}","${a}","${s}"`) })
    const blob = new Blob([rows.join('\n')], {type:'text/csv'}); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href=url; a.download=`${t.name.replace(/\s+/g,'_')}_fixtures.csv`; a.click(); a.remove(); URL.revokeObjectURL(url)
  }

  if(!t) return null
  return (
    <div>
      <div className="flex justify-between items-start">
        <div>
          <h2 className="text-xl font-semibold">{t.name}</h2>
          <div className="text-sm text-slate-500">Type: {t.type} • {t.teams.length} teams</div>
        </div>
        <div className="flex gap-2">
          <button className="px-3 py-2 border rounded" onClick={regenerate}>Regenerate Fixtures</button>
          <button className="px-3 py-2 bg-sky-600 text-white rounded" onClick={()=>onSync(t)}>Sync</button>
          <button className="px-3 py-2 border rounded" onClick={exportCSV}>Export Fixtures</button>
        </div>
      </div>

      <div className="mt-4 grid md:grid-cols-2 gap-4">
        <div>
          <div className="font-semibold mb-2">Standings</div>
          <table className="w-full text-sm border rounded">
            <thead className="bg-slate-50"><tr><th className="p-2">#</th><th>Team</th><th>Pts</th><th>GF</th><th>GA</th></tr></thead>
            <tbody>
              {computeStandings().map((s,i)=> <tr key={s.id}><td className="p-2">{i+1}</td><td>{s.name}</td><td>{s.points}</td><td>{s.gf}</td><td>{s.ga}</td></tr>)}
            </tbody>
          </table>
        </div>

        <div>
          <div className="font-semibold mb-2">Fixtures</div>
          <div>
            {t.fixtures.length===0 && <div className="text-slate-500">No fixtures — regenerate to create schedule</div>}
            {t.fixtures.map(f=>{
              const home = (t.teams.find(x=>x.id===f.home)||{name:f.home}).name
              const away = (t.teams.find(x=>x.id===f.away)||{name:f.away}).name
              return (
                <div key={f.id} className="p-3 border rounded mb-2 flex items-center justify-between">
                  <div><div className="font-medium">{home} <span className="text-sm">vs</span> {away}</div><div className="text-xs text-slate-500">Round {f.round}</div></div>
                  <div className="flex gap-2 items-center">
                    <input type="number" min={0} placeholder="H" className="w-16 border p-1 rounded" id={`h-${f.id}`} />
                    <input type="number" min={0} placeholder="A" className="w-16 border p-1 rounded" id={`a-${f.id}`} />
                    <button className="px-2 py-1 bg-sky-600 text-white rounded" onClick={()=>{ const h=parseInt(document.getElementById('h-'+f.id).value||'0',10); const a=parseInt(document.getElementById('a-'+f.id).value||'0',10); saveScore(f.id,h,a) }}>Save</button>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}