import React from 'react'

export default function TournamentList({tournaments, active, onSelect}){
  if(!tournaments || tournaments.length===0) return <div className="text-slate-500">No tournaments yet</div>
  return (
    <ul>
      {tournaments.map(t => (
        <li key={t.id} className={`p-3 rounded-md mb-2 ${t.id===active ? 'bg-sky-50 border border-sky-200 font-semibold' : 'border border-slate-100'}`}>
          <button className="w-full text-left" onClick={()=>onSelect(t.id)}>{t.name} <div className="text-xs text-slate-500">{t.teams?.length || 0} teams</div></button>
        </li>
      ))}
    </ul>
  )
}