import React, {useState} from 'react'

export default function LoginModal({open, onClose, onLogin}){
  const [url, setUrl] = useState(localStorage.getItem('backend_url') || 'http://localhost:3000')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  if(!open) return null
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg shadow-lg w-full max-w-md p-4">
        <h3 className="font-semibold mb-2">Connect & Login</h3>
        <label className="block mb-2">Backend URL<input className="border p-2 rounded w-full" value={url} onChange={e=>setUrl(e.target.value)} /></label>
        <label className="block mb-2">Username<input className="border p-2 rounded w-full" value={username} onChange={e=>setUsername(e.target.value)} /></label>
        <label className="block mb-2">Password<input type="password" className="border p-2 rounded w-full" value={password} onChange={e=>setPassword(e.target.value)} /></label>
        <div className="flex justify-end gap-2">
          <button className="px-3 py-2 rounded border" onClick={onClose}>Cancel</button>
          <button className="px-3 py-2 rounded bg-sky-600 text-white" onClick={()=>onLogin(url, username, password)}>Login</button>
        </div>
      </div>
    </div>
  )
}