import React, {useState} from 'react'

export default function CreateModal({open, onClose, onCreate}){
  const [name, setName] = useState('')
  const [type, setType] = useState('round-robin')
  const [teams, setTeams] = useState('')

  if(!open) return null
  const submit = async ()=>{
    const tnames = teams.split(/\n|,/).map(s=>s.trim()).filter(Boolean)
    if(tnames.length<2) return alert('Add at least 2 teams')
    const t = { id: Date.now().toString(36), name: name || 'Untitled', type, teams: tnames.map(n=>({id:Date.now().toString(36)+n.slice(0,3), name:n})), fixtures: [] }
    await onCreate(t); onClose(); setName(''); setTeams(''); setType('round-robin')
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg shadow-lg w-full max-w-md p-4">
        <h3 className="font-semibold mb-2">Create Tournament</h3>
        <label className="block mb-2">Title<input className="border p-2 rounded w-full" value={name} onChange={e=>setName(e.target.value)} /></label>
        <label className="block mb-2">Type<select value={type} onChange={e=>setType(e.target.value)} className="border p-2 rounded w-full"><option value="round-robin">Round Robin</option><option value="knockout">Knockout</option></select></label>
        <label className="block mb-2">Teams<textarea className="border p-2 rounded w-full" rows={5} value={teams} onChange={e=>setTeams(e.target.value)} placeholder="one per line" /></label>
        <div className="flex justify-end gap-2">
          <button className="px-3 py-2 rounded border" onClick={onClose}>Cancel</button>
          <button className="px-3 py-2 rounded bg-sky-600 text-white" onClick={submit}>Create</button>
        </div>
      </div>
    </div>
  )
}