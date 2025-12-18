import React, {useEffect, useState} from 'react'
import TournamentList from './components/TournamentList'
import TournamentView from './components/TournamentView'
import CreateModal from './components/CreateModal'
import LoginModal from './components/LoginModal'
import AdSlot from './components/AdSlot'
import axios from 'axios'

const STORAGE_KEY = 'tournaments_v1'

export default function App(){
  const [state, setState] = useState({tournaments:[]})
  const [active, setActive] = useState(null)
  const [showModal, setShowModal] = useState(false)
  const [showLogin, setShowLogin] = useState(false)
  const [token, setToken] = useState(localStorage.getItem('token') || '')
  const [backend, setBackend] = useState(localStorage.getItem('backend_url') || import.meta.env.VITE_BACKEND_URL || '')
  const [user, setUser] = useState(null)

  useEffect(()=>{
    const raw = localStorage.getItem(STORAGE_KEY)
    if(raw) setState(JSON.parse(raw))
  },[])

  useEffect(()=>{ localStorage.setItem(STORAGE_KEY, JSON.stringify(state)) },[state])

  useEffect(()=>{ if(token && backend) fetchMe() },[token, backend])

  useEffect(()=>{ // if returned from Stripe checkout
    try{
      const params = new URLSearchParams(window.location.search)
      if(params.get('session_id')){ if(token && backend) { fetchMe(); alert('Payment completed — your plan should be updated') } window.history.replaceState({}, '', window.location.pathname)
      }
    }catch(e){}
  }, [])

  const addTournamentLocal = (t) => { setState(s=>({tournaments:[...s.tournaments,t]})); setActive(t.id) }
  const updateTournament = (t) => { setState(s=>({tournaments: s.tournaments.map(x => x.id===t.id ? t : x)})) }

  async function fetchMe(){
    try{
      const res = await axios.get(`${backend}/api/me`, {headers:{Authorization:`Bearer ${token}`}})
      setUser(res.data)
    }catch(e){ console.warn('fetchMe failed', e.message); setUser(null) }
  }

  // create tournament (server-backed if possible, with monthly free limit enforcement)
  async function createTournament(t){
    if(backend && token){
      try{
        await axios.post(`${backend}/api/tournaments`, t, {headers:{Authorization:`Bearer ${token}`}})
        addTournamentLocal(t)
        alert('Tournament created on server')
        return
      }catch(err){
        if(err.response && err.response.status === 402){
          if(confirm('You reached monthly free limit. Upgrade to Pro to create more tournaments?')){
            try{
              await axios.post(`${backend}/api/billing/upgrade`, {}, {headers:{Authorization:`Bearer ${token}`}})
              alert('Upgraded to Pro for 30 days. Creating tournament now...')
              await axios.post(`${backend}/api/tournaments`, t, {headers:{Authorization:`Bearer ${token}`}})
              addTournamentLocal(t)
              return
            }catch(e){ alert('Upgrade failed: '+(e.response?.data?.error||e.message)); return }
          }
        }
        alert('Create failed: '+(err.response?.data?.error||err.message))
        return
      }
    }
    // fallback to local creation
    addTournamentLocal(t)
  }

  async function loginBackend(url, username, password){
    setBackend(url); localStorage.setItem('backend_url', url)
    try{
      const res = await axios.post(`${url}/api/auth/login`, {username, password})
      setToken(res.data.token); localStorage.setItem('token', res.data.token)
      await fetchMe()
      setShowLogin(false)
      alert('Logged in')
    }catch(e){ alert('Login failed: '+(e.response?.data?.error||e.message)) }
  }

  function logout(){ setToken(''); setUser(null); localStorage.removeItem('token') }

  return (
    <div className="min-h-screen">
      <header className="bg-white border-b py-4">
        <div className="container flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="text-2xl">🏆</div>
            <div>
              <div className="font-semibold">Tournament Manager</div>
              <div className="text-sm text-slate-500">Organize fixtures, scores & standings</div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button className="btn" onClick={()=>setShowModal(true)}>New Tournament</button>
            <button className="btn" onClick={()=>{ const sample = {id:Date.now().toString(36), name:'Sample Cup', type:'round-robin', teams:[{id:'a',name:'Alpha'},{id:'b',name:'Beta'}], fixtures:[]}; sample.fixtures = []; addTournamentLocal(sample)}}>Load Sample</button>
            {user?.plan !== 'pro' && token && <button className="btn" onClick={async ()=>{
              try{ const res = await (await import('axios')).default.post(`${backend}/api/billing/create-checkout-session`, {}, {headers:{Authorization:`Bearer ${token}`}}); window.location = res.data.url }
              catch(e){ alert('Upgrade failed: '+(e.response?.data?.error||e.message)) }
            }}>Upgrade</button>}
            <button className="btn" onClick={()=>setShowLogin(true)}>{token ? (user?.username||'Account') : 'Connect / Login'}</button>
            {token && <button className="btn" onClick={logout}>Logout</button>}
            <div className="text-sm text-slate-500">{backend || 'No server'} {user && <span className="ml-2">• Plan: {user.plan}</span>}</div>
          </div>
        </div>
      </header>

      <main className="container grid md:grid-cols-4 gap-4 mt-6">
        <aside className="md:col-span-1">
          <div className="card">
            <TournamentList tournaments={state.tournaments} active={active} onSelect={setActive} />
            <div className="mt-4"><AdSlot /></div>
          </div>
        </aside>

        <section className="md:col-span-3">
          <div className="card">
            {active ? <TournamentView tournament={state.tournaments.find(t=>t.id===active)} onUpdate={updateTournament} backend={backend} token={token} onLocalUpdate={updateTournament} /> : <div className="text-slate-500">Select a tournament</div> }
          </div>
        </section>
      </main>

      <CreateModal open={showModal} onClose={()=>setShowModal(false)} onCreate={createTournament} />
      <LoginModal open={showLogin} onClose={()=>setShowLogin(false)} onLogin={loginBackend} />
    </div>
  )
}