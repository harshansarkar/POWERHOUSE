/* Enhanced single-file SPA: CSV import/export, knockout generator, better UI & responsive */
const qs = (sel, root = document) => root.querySelector(sel)
const qsa = (sel, root = document) => Array.from(root.querySelectorAll(sel))

// Basic storage helpers
const STORAGE_KEY = 'tournaments_v1'
const THEME_KEY = 'theme_pref'
function loadData(){
  const raw = localStorage.getItem(STORAGE_KEY)
  return raw ? JSON.parse(raw) : {tournaments:[]}
}
function saveData(data){
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
}

// Theme helpers
function applyTheme(t){
  const html = document.documentElement
  if(t === 'dark'){
    html.classList.add('dark')
    const btn = qs('#btn-theme'); if(btn){ btn.textContent = '☀️'; btn.setAttribute('aria-pressed','true') }
  } else {
    html.classList.remove('dark')
    const btn = qs('#btn-theme'); if(btn){ btn.textContent = '🌙'; btn.setAttribute('aria-pressed','false') }
  }
}
function loadTheme(){
  const saved = localStorage.getItem(THEME_KEY)
  if(saved){ applyTheme(saved); return }
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
  applyTheme(prefersDark ? 'dark' : 'light')
}
function toggleTheme(){
  const html = document.documentElement
  const isDark = html.classList.contains('dark')
  const next = isDark ? 'light' : 'dark'
  localStorage.setItem(THEME_KEY, next)
  applyTheme(next)
}
// wire theme button
setTimeout(()=>{
  const btn = qs('#btn-theme')
  if(btn){
    btn.addEventListener('click', ()=> toggleTheme())
    btn.addEventListener('keydown', (e)=>{ if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); toggleTheme() } })
  }
  loadTheme()
}, 0)

// Utilities
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,6)
function downloadCSV(filename, text){
  const blob = new Blob([text], {type:'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url)
}
function parseCSV(text){
  // very small CSV parser: splits lines and comma, trims quotes
  const lines = text.split(/\r?\n/).map(l=>l.trim()).filter(Boolean)
  if(lines.length === 0) return []
  const headers = lines[0].split(',').map(h=>h.trim().replace(/^"|"$/g,'').toLowerCase())
  const rows = lines.slice(1).map(l => l.split(',').map(c=>c.trim().replace(/^"|"$/g,'')))
  const results = rows.map(cols => {
    const obj = {}
    for(let i=0;i<cols.length;i++) obj[headers[i] || `col${i+1}`] = cols[i]
    return obj
  })
  return results
}

// Round-robin generator
function generateRoundRobin(teams){
  const n = teams.length
  if(n < 2) return []
  const list = teams.slice()
  const isOdd = n % 2 === 1
  if(isOdd) list.push({id:'bye', name:'BYE'})
  const m = list.length
  const rounds = []
  for(let r=0;r<m-1;r++){
    const pairs = []
    for(let i=0;i<m/2;i++){
      const a = list[i]
      const b = list[m-1-i]
      if(a.id !== 'bye' && b.id !== 'bye') pairs.push({home:a.id, away:b.id, id:uid(), played:false, round: r+1})
    }
    rounds.push(pairs)
    list.splice(1,0,list.pop())
  }
  return rounds.flat()
}

// Knockout generator (single elimination initial round)
function generateKnockout(teams){
  const names = teams.slice()
  const n = names.length
  if(n < 2) return []
  // shuffle lightly for variety (deterministic enough)
  // simple seeding: pairs in order, if odd add byes
  const nextPow2 = Math.pow(2, Math.ceil(Math.log2(n)))
  const byes = nextPow2 - n
  const slots = names.slice()
  // add placeholders for byes
  for(let i=0;i<byes;i++) slots.push({id:'bye-'+i, name:'BYE'})
  const m = slots.length
  const matches = []
  for(let i=0;i<m/2;i++){
    const a = slots[i]
    const b = slots[m-1-i]
    matches.push({id:uid(), home:a.id, away:b.id, round:1, played:false})
  }
  // Note: higher rounds placeholders can be added later as matches filled
  return matches
}

// Standings computation (only meaningful for round-robin)
function computeStandings(tournament){
  const teams = Object.fromEntries(tournament.teams.map(t => [t.id, {id:t.id,name:t.name,played:0,win:0,draw:0,loss:0, gf:0,ga:0,points:0}]))
  tournament.fixtures.forEach(f => {
    if(!f.played) return
    const a = teams[f.home]
    const b = teams[f.away]
    if(!a || !b) return
    a.played++; b.played++
    a.gf += f.scoreHome; a.ga += f.scoreAway
    b.gf += f.scoreAway; b.ga += f.scoreHome
    if(f.scoreHome > f.scoreAway){ a.win++; b.loss++; a.points += 3 }
    else if(f.scoreHome < f.scoreAway){ b.win++; a.loss++; b.points += 3 }
    else { a.draw++; b.draw++; a.points += 1; b.points += 1 }
  })
  return Object.values(teams).sort((x,y) => (y.points - x.points) || ((y.gf - y.ga) - (x.gf - x.ga)) || (y.gf - x.gf))
}

// Rendering & DOM
const els = {
  list: qs('#tournament-list'),
  content: qs('#content'),
  modal: qs('#modal'),
  btnNew: qs('#btn-new'),
  btnSample: qs('#btn-sample'),
  btnExportAll: qs('#btn-export-all'),
  btnClear: qs('#btn-clear'),
  btnImport: qs('#btn-import'),
  fileInput: qs('#file-input'),
  btnBackendConnect: qs('#btn-backend-connect'),
  backendStatus: qs('#backend-status'),
  search: qs('#search'),
  tName: qs('#t-name'),
  tType: qs('#t-type'),
  tTeams: qs('#t-teams'),
  createT: qs('#create-t'),
  cancelT: qs('#cancel-t')
}
let state = loadData()
let activeId = null
// read backend URL from localStorage
let BACKEND_URL = localStorage.getItem('backend_url') || null
if(BACKEND_URL) els.backendStatus.textContent = BACKEND_URL

// search filtering
let searchQuery = ''
els.search.addEventListener('input', (e)=>{ searchQuery = e.target.value.trim().toLowerCase(); renderList() })

function renderList(){
  els.list.innerHTML = ''
  state.tournaments.filter(t => t.name.toLowerCase().includes(searchQuery)).forEach(t => {
    const li = document.createElement('li')
    const title = document.createElement('span')
    title.textContent = `${t.name} (${t.teams.length} teams)`
    title.className = 't-item-title'
    li.appendChild(title)
    li.dataset.id = t.id
    if(t.id === activeId) li.classList.add('active')
    // open tournament when clicking the item (but not when clicking the delete button)
    li.addEventListener('click', () => { showInterstitial(()=>{ activeId = t.id; render() }) })

    // per-item delete button
    const del = document.createElement('button')
    del.className = 'btn small delete-btn'
    del.textContent = 'Delete'
    del.setAttribute('aria-label', `Delete tournament ${t.name}`)
    del.addEventListener('click', (e) => {
      e.stopPropagation()
      if(!confirm(`Delete '${t.name}'? This cannot be undone.`)) return
      deleteTournament(t.id)
    })
    li.appendChild(del)

    els.list.appendChild(li)
  })
}

function render(){
  renderList()
  const t = state.tournaments.find(x => x.id === activeId)
  if(!t){
    els.content.innerHTML = `<p class="muted">Select a tournament or create a new one.</p>`
    return
  }
  els.content.innerHTML = ''

  const header = document.createElement('div')
  header.className = 'card'
  const actions = document.createElement('div')
  actions.className = 'actions'
  actions.innerHTML = `<button class="btn" id="export-teams">Export Teams</button><button class="btn" id="export-fixtures">Export Fixtures</button><button class="btn" id="import-into">Import Teams</button><button class="btn" id="make-knockout">Generate Knockout</button><button class="btn" id="sync-server">Sync to Server</button>`
  header.innerHTML = `<h2>${t.name}</h2><p class="small">Type: ${t.type} • Teams: ${t.teams.length}</p>`
  header.appendChild(actions)
  els.content.appendChild(header)

  // actions binding
  qs('#export-teams', header).addEventListener('click', ()=> exportTeams(t.id))
  qs('#export-fixtures', header).addEventListener('click', ()=> exportFixtures(t.id))
  qs('#import-into', header).addEventListener('click', ()=> els.fileInput.click())
  qs('#make-knockout', header).addEventListener('click', ()=>{
    if(!confirm('Replace fixtures with a single-elimination bracket?')) return
    t.type = 'knockout'
    t.fixtures = generateKnockout(t.teams)
    saveData(state); render()
  })
  qs('#sync-server', header).addEventListener('click', ()=> syncToServer(t.id))

  // show server status indicator if available
  if(BACKEND_URL){ els.backendStatus.textContent = BACKEND_URL } else { els.backendStatus.textContent = 'No server' }

  // Standings (only show if round-robin or if fixtures exist)
  if(t.type === 'round-robin'){
    const standCard = document.createElement('div')
    standCard.className = 'card'
    const standings = computeStandings(t)
    const table = document.createElement('table')
    table.className = 'table standings'
    table.innerHTML = `<thead><tr><th>Pos</th><th>Team</th><th>Pts</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>GD</th></tr></thead>`
    const body = document.createElement('tbody')
    standings.forEach((s,i) => {
      const tr = document.createElement('tr')
      tr.innerHTML = `<td>${i+1}</td><td>${s.name}</td><td>${s.points}</td><td>${s.win}</td><td>${s.draw}</td><td>${s.loss}</td><td>${s.gf}</td><td>${s.ga}</td><td>${s.gf - s.ga}</td>`
      body.appendChild(tr)
    })
    table.appendChild(body)
    standCard.innerHTML = `<h3>Standings</h3>`
    standCard.appendChild(table)
    els.content.appendChild(standCard)
  }

  // Fixtures
  const fixturesCard = document.createElement('div')
  fixturesCard.className = 'card'
  fixturesCard.innerHTML = `<h3>Fixtures</h3>`

  if(t.type === 'knockout'){
    // group by round
    const rounds = Object.values(t.fixtures.reduce((acc,f)=>{ acc[f.round] = acc[f.round] || []; acc[f.round].push(f); return acc }, {}))
    const container = document.createElement('div')
    container.style.display = 'flex'; container.style.gap = '18px'
    rounds.forEach((r,idx)=>{
      const col = document.createElement('div')
      col.style.minWidth = '180px'
      col.innerHTML = `<h4 class="small">Round ${idx+1}</h4>`
      r.forEach(m => {
        const home = (t.teams.find(x => x.id === m.home) || {name:m.home}).name
        const away = (t.teams.find(x => x.id === m.away) || {name:m.away}).name
        const div = document.createElement('div')
        div.style.padding='8px'; div.style.border='1px solid #eef2ff'; div.style.borderRadius='8px'; div.style.marginBottom='8px'
        div.innerHTML = `<div style="font-weight:600">${home} <span style="font-weight:400">vs</span> ${away}</div>`
        // score entry
        const sh = document.createElement('input'); sh.type='number'; sh.className='score-input'; sh.min=0; sh.placeholder='H';
        const sa = document.createElement('input'); sa.type='number'; sa.className='score-input'; sa.min=0; sa.placeholder='A';
        const btn = document.createElement('button'); btn.className='btn'; btn.textContent='Save'
        btn.addEventListener('click', ()=>{ saveScore(t.id, m.id, parseInt(sh.value||'0',10), parseInt(sa.value||'0',10)) })
        const row = document.createElement('div'); row.className='flex'
        row.appendChild(sh); row.appendChild(sa); row.appendChild(btn)
        div.appendChild(row)
        col.appendChild(div)
      })
      container.appendChild(col)
    })
    fixturesCard.appendChild(container)
  } else {
    const ftable = document.createElement('table')
    ftable.className = 'table'
    ftable.innerHTML = `<thead><tr><th>Round</th><th>Home</th><th></th><th>Away</th><th>Result</th></tr></thead>`
    const fbody = document.createElement('tbody')
    t.fixtures.forEach(f => {
      const tr = document.createElement('tr')
      const home = (t.teams.find(x => x.id === f.home) || {name:f.home}).name
      const away = (t.teams.find(x => x.id === f.away) || {name:f.away}).name
      const scoreDisplay = f.played ? `${f.scoreHome} - ${f.scoreAway}` : '—'
      tr.innerHTML = `<td>${f.round || '-'}</td><td>${home}</td><td>v</td><td>${away}</td><td><span class="small">${scoreDisplay}</span></td>`
      const scoreTd = tr.querySelector('td:last-child')
      const form = document.createElement('div')
      form.className = 'flex'
      const sh = document.createElement('input'); sh.type='number'; sh.className='score-input'; sh.min=0; sh.placeholder='H';
      const sa = document.createElement('input'); sa.type='number'; sa.className='score-input'; sa.min=0; sa.placeholder='A';
      const btn = document.createElement('button'); btn.className='btn'; btn.textContent='Save'
      btn.addEventListener('click', () => { const h = parseInt(sh.value||'0',10); const a = parseInt(sa.value||'0',10); saveScore(t.id, f.id, h, a) })
      form.appendChild(sh); form.appendChild(sa); form.appendChild(btn)
      scoreTd.appendChild(form)
      fbody.appendChild(tr)
    })
    ftable.appendChild(fbody)
    fixturesCard.appendChild(ftable)
  }

  els.content.appendChild(fixturesCard)

  // Teams list
  const teamsCard = document.createElement('div')
  teamsCard.className = 'card'
  teamsCard.innerHTML = `<h3>Teams</h3>`
  const ul = document.createElement('ul')
  ul.style.padding='0'; ul.style.listStyle='none'
  t.teams.forEach(tm => { const li = document.createElement('li'); li.style.padding='6px 0'; li.textContent = tm.name; ul.appendChild(li) })
  teamsCard.appendChild(ul)
  els.content.appendChild(teamsCard)
}

function deleteTournament(id){
  const idx = state.tournaments.findIndex(t => t.id === id)
  if(idx === -1) return
  const removed = state.tournaments.splice(idx,1)
  if(activeId === id) activeId = null
  saveData(state)
  render()
}

function saveScore(tid, fid, h, a){
  const t = state.tournaments.find(x => x.id === tid)
  const f = t.fixtures.find(x => x.id === fid)
  if(!f) return
  f.scoreHome = h; f.scoreAway = a; f.played = true
  saveData(state); render()
}

// Import & export helpers
function exportTeams(tid){
  const t = state.tournaments.find(x => x.id === tid)
  const rows = ['name']
  t.teams.forEach(tm => rows.push(tm.name))
  downloadCSV(`${t.name.replace(/\s+/g,'_')}_teams.csv`, rows.join('\n'))
}
function exportFixtures(tid){
  const t = state.tournaments.find(x => x.id === tid)
  const rows = ['round,home,away,score']
  t.fixtures.forEach(f => {
    const h = (t.teams.find(x=>x.id===f.home)||{name:f.home}).name
    const a = (t.teams.find(x=>x.id===f.away)||{name:f.away}).name
    const s = f.played ? `${f.scoreHome}-${f.scoreAway}` : ''
    rows.push(`${f.round||''},"${h}","${a}","${s}"`)
  })
  downloadCSV(`${t.name.replace(/\s+/g,'_')}_fixtures.csv`, rows.join('\n'))
}

// global export of all tournaments
els.btnExportAll.addEventListener('click', ()=>{
  const rows = ['tournament,teams,fixtures']
  state.tournaments.forEach(t => rows.push(`"${t.name}",${t.teams.length},${t.fixtures.length}`))
  downloadCSV('tournaments_overview.csv', rows.join('\n'))
})

// file import handler
els.btnImport.addEventListener('click', ()=> els.fileInput.click())
els.fileInput.addEventListener('change', async (ev)=>{
  const file = ev.target.files && ev.target.files[0]
  if(!file) return
  const txt = await file.text()
  const rows = parseCSV(txt)
  if(rows.length === 0){ alert('CSV appears empty'); els.fileInput.value=''; return }
  // detect header
  const nameField = Object.keys(rows[0]).find(k=>/name|team/i.test(k)) || Object.keys(rows[0])[0]
  const names = rows.map(r => r[nameField]).filter(Boolean)
  if(names.length === 0){ alert('No team names found in CSV'); els.fileInput.value=''; return }
  if(activeId){
    if(confirm('Add teams to selected tournament? Cancel to create a new tournament.')){
      const t = state.tournaments.find(x => x.id === activeId)
      const limits = getPlanLimits(currentPlan)
      if(t.teams.length + names.length > limits.teams){ alert(`Adding teams would exceed plan limit of ${limits.teams} teams.`); els.fileInput.value=''; return }
      names.forEach(n=>t.teams.push({id:uid(), name:n}))
      // regenerate fixtures for round-robin if applicable
      if(t.type === 'round-robin') t.fixtures = generateRoundRobin(t.teams)
      saveData(state); render(); els.fileInput.value=''; return
    }
  }
  // create new tournament from CSV
  const limits = getPlanLimits(currentPlan)
  if(names.length > limits.teams){ if(!confirm(`CSV has ${names.length} teams which exceeds your plan's limit of ${limits.teams}. Truncate to the first ${limits.teams} teams?`)) { els.fileInput.value=''; return } names.splice(limits.teams) }
  const t = { id: uid(), name: file.name.replace(/\.[^/.]+$/, ''), type: 'round-robin', teams: names.map(n=>({id:uid(), name:n})), fixtures: [] }
  t.fixtures = generateRoundRobin(t.teams)
  state.tournaments.push(t); saveData(state); activeId = t.id; render(); els.fileInput.value=''
})

// backend connect
els.btnBackendConnect.addEventListener('click', ()=>{
  const url = prompt('Backend base URL (e.g. http://localhost:3000)')
  if(!url) return
  BACKEND_URL = url.replace(/\/$/, '')
  localStorage.setItem('backend_url', BACKEND_URL)
  els.backendStatus.textContent = BACKEND_URL
  // re-detect Pro status now that backend is set
  detectProStatus().catch(()=>{})
})

// sync to server (POST tournament)
async function syncToServer(tid){
  if(!BACKEND_URL){ alert('No backend URL set. Click Connect and set your server URL.'); return }
  const t = state.tournaments.find(x=>x.id===tid)
  if(!t) return
  try{
    const res = await fetch(`${BACKEND_URL}/api/tournaments`, {
      method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(t)
    })
    if(!res.ok) throw new Error(await res.text())
    alert('Tournament synced to server')
  }catch(err){
    alert('Sync failed: '+err.message)
  }
}

// Handlers for modal/create
els.btnNew.addEventListener('click', () => { els.modal.classList.remove('hidden'); els.tName.focus() })
els.cancelT.addEventListener('click', () => { els.modal.classList.add('hidden'); clearModal() })
function clearModal(){ els.tName.value=''; els.tTeams.value=''; els.tType.value='round-robin' }

els.createT.addEventListener('click', () => {
  const name = els.tName.value.trim() || `T-${Date.now()}`
  const type = els.tType.value
  const teamsRaw = els.tTeams.value.trim()
  const teamsArr = parseTeamsInput(teamsRaw)
  if(teamsArr.length < 2){ alert('Please add at least two teams.'); return }

  // determine plan limits
  const limits = getPlanLimits(currentPlan)
  // monthly limit check
  const thirtyDaysAgo = Math.floor(Date.now()/1000) - 30*24*3600
  const createdCount = state.tournaments.filter(t => (t.created_at || 0) >= thirtyDaysAgo).length
  if(createdCount >= limits.monthly){ alert(`Monthly limit reached for ${currentPlan} plan: ${limits.monthly} tournaments per 30 days.`); return }
  // team size check
  if(teamsArr.length > limits.teams){ alert(`Team limit exceeded for ${currentPlan} plan: max ${limits.teams} teams per tournament.`); return }

  const t = { id: uid(), name, type, teams: teamsArr.map(n=>({id:uid(), name:n})), fixtures:[], created_at: Math.floor(Date.now()/1000) }
  if(type === 'round-robin') t.fixtures = generateRoundRobin(t.teams)
  else if(type === 'knockout') t.fixtures = generateKnockout(t.teams)
  state.tournaments.push(t); saveData(state); activeId = t.id; render(); els.modal.classList.add('hidden'); clearModal()
})

function parseTeamsInput(raw){
  if(!raw) return []
  const lines = raw.split(/[\n,]+/).map(s=>s.trim()).filter(Boolean)
  return lines
}

// Sample data loader
els.btnSample.addEventListener('click', ()=>{
  const sampleTeams = ['Alphas','Betas']
  const t = { id: uid(), name: 'College Cup (Sample)', type:'round-robin', teams: sampleTeams.map(n=>({id:uid(),name:n})), fixtures: [] }
  t.fixtures = generateRoundRobin(t.teams)
  state.tournaments.push(t); saveData(state); activeId = t.id; render()
})

// Clear all data
els.btnClear.addEventListener('click', ()=>{
  if(!confirm('Clear all data?')) return
  state = {tournaments:[]}; saveData(state); activeId = null; render()
})

// Interstitial ad and pricing helpers + Pro detection
let isPro = false

function getPlanLimits(plan){
  // returns { monthly, teams }
  switch(plan){
    case 'club': return { monthly:20, teams:16 }
    case 'pro': return { monthly:10, teams:4 }
    default: return { monthly:1, teams:2 }
  }
}

function setProUI(){
  // hide bottom ads
  const bottom = qs('#ad-bottom')
  if(isPro && bottom) bottom.style.display = 'none'
  if(!isPro && bottom) bottom.style.display = ''
  // update pricing modal button states
  const proCardBtn = qs('#pricing-modal .price-card.price-pro button')
  if(proCardBtn) proCardBtn.textContent = isPro ? 'Current' : 'Upgrade'
  if(proCardBtn) proCardBtn.disabled = !!isPro
  // show a small "No Ads" badge in the header
  const badge = qs('#pro-badge')
  if(badge){
    if(isPro){
      const label = currentPlan === 'club' ? 'Club' : 'Pro'
      badge.textContent = `✅ No Ads (${label})`
      badge.classList.remove('hidden')
    } else badge.classList.add('hidden')
  }
  // update pricing modal note
  const noAdsNote = qs('#pricing-modal .no-ads-note')
  if(noAdsNote) noAdsNote.textContent = isPro ? 'Ads are disabled for your plan.' : 'Pro removes ads.'
}

async function detectProStatus(){
  // test override: developer/test can set localStorage.plan_demo = 'pro' or 'club'
  const demo = localStorage.getItem('plan_demo')
  if(demo){ currentPlan = demo; isPro = (demo === 'pro' || demo === 'club'); setProUI(); return }
  if(!BACKEND_URL){ setProUI(); return }
  const token = localStorage.getItem('auth_token')
  if(!token){ setProUI(); return }
  try{
    const res = await fetch(`${BACKEND_URL}/api/me`, { headers: { Authorization: `Bearer ${token}` } })
    if(res.ok){ const json = await res.json(); currentPlan = json.plan || 'free'; isPro = (currentPlan === 'pro' || currentPlan === 'club') }
  }catch(e){ /* ignore */ }
  setProUI(); rotateBottomAd()
}

function showInterstitial(next){
  if(isPro){ return next && next() }
  const overlay = document.getElementById('interstitial-ad')
  if(!overlay) return next && next()
  overlay.classList.remove('hidden')
  let done = false
  const finish = ()=>{ if(done) return; done = true; overlay.classList.add('hidden'); try{ next && next() }catch(e){} }
  const tid = setTimeout(()=> finish(), 1200)
  const skipBtn = overlay.querySelector('.skip')
  if(skipBtn){ skipBtn.addEventListener('click', ()=>{ clearTimeout(tid); finish() }, {once:true}) }
}

// Pricing modal bindings
const pricingModal = qs('#pricing-modal')
const btnPricing = qs('#btn-pricing')
const btnUpgrade = qs('#btn-upgrade')
const btnClosePricing = qs('#close-pricing')
const btnUpgradeNow = qs('#btn-upgrade-now')

// helper to open the pricing modal with smooth scroll
function openPricingModal(){
  if(!pricingModal) return
  try{ pricingModal.scrollIntoView({behavior:'smooth', block:'center'}) }catch(e){}
  // show modal after a short delay so the scroll animation is visible
  setTimeout(()=>{ pricingModal.classList.remove('hidden'); btnUpgradeNow && btnUpgradeNow.focus() }, 350)
}

if(btnPricing) btnPricing.addEventListener('click', openPricingModal)
if(btnClosePricing) btnClosePricing.addEventListener('click', ()=> pricingModal.classList.add('hidden'))
if(btnUpgrade) btnUpgrade.addEventListener('click', ()=>{ openPricingModal() })
// wire upgrade buttons (supports multiple plans)
const planButtons = pricingModal ? Array.from(pricingModal.querySelectorAll('button[data-plan]')) : []
planButtons.forEach(b => b.addEventListener('click', ()=> startCheckout(b.dataset.plan)))

async function startCheckout(plan){
  if(!BACKEND_URL){ alert('No backend configured. Set your backend URL via Connect to enable checkout.'); return }
  try{
    const token = localStorage.getItem('auth_token')
    const headers = {'Content-Type':'application/json'}
    if(token) headers['Authorization'] = `Bearer ${token}`
    const res = await fetch(`${BACKEND_URL}/api/billing/create-checkout-session`, {method:'POST', headers, body: JSON.stringify({plan})})
    if(!res.ok) throw new Error(await res.text())
    const json = await res.json()
    // If checkout returns a direct url, redirect; if it returns immediate ok (test/mock), set Pro locally
    if(json.url){
      window.location = json.url
    } else if(json.ok){
      // Mock or immediate upgrade (server-side test endpoint)
      localStorage.setItem('isPro_demo','1')
      isPro = true
      setProUI()
      pricingModal && pricingModal.classList.add('hidden')
      alert('Account upgraded to Pro (demo) — ads muted')
    } else {
      alert('Checkout created. Open your server to complete payment.')
    }
  }catch(err){ alert('Checkout failed: '+err.message) }
}

// Ad visibility helpers
function adHiddenUntil(){
  const raw = localStorage.getItem('ad_hide_until')
  if(!raw) return 0
  const ts = parseInt(raw,10)
  return Number.isFinite(ts) ? ts : 0
}
function isAdHidden(){
  const until = adHiddenUntil()
  return until > Date.now()
}

// Rotate bottom ad messages in demo mode (improved)
let adRotateTID = null
function rotateBottomAd(){
  const adEl = qs('#ad-bottom')
  const titleEl = qs('#ad-bottom .ad-title')
  if(!adEl || !titleEl) return
  // hide if Pro or dismissed
  if(isPro || isAdHidden()){ adEl.classList.remove('show'); adEl.classList.add('hide'); adEl.setAttribute('aria-hidden','true'); return }
  // animate in
  setTimeout(()=>{ adEl.classList.remove('hide'); adEl.classList.add('show'); adEl.setAttribute('aria-hidden','false') }, 80)
  const msgs = ['Sponsored — Support local sports', 'Buy Pro — Unlimited tournaments', 'Local sponsors — Help college teams']
  let idx = 0
  titleEl.textContent = msgs[idx]
  if(adRotateTID) clearInterval(adRotateTID)
  adRotateTID = setInterval(()=>{ idx = (idx+1)%msgs.length; titleEl.textContent = msgs[idx] }, 8000)
}

// ad actions: close and CTA
const adBottomEl = qs('#ad-bottom')
const adCloseBtn = qs('#ad-close')
const adCtaBtn = qs('#ad-cta')
if(adCloseBtn){ adCloseBtn.addEventListener('click', ()=>{
  const until = Date.now() + 10*60*1000 // hide for 10 minutes
  localStorage.setItem('ad_hide_until', String(until))
  if(adRotateTID) clearInterval(adRotateTID)
  if(adBottomEl){ adBottomEl.classList.remove('show'); adBottomEl.classList.add('hide'); adBottomEl.setAttribute('aria-hidden','true') }
}) }
if(adCtaBtn){ adCtaBtn.addEventListener('click', ()=>{ openPricingModal() }) }

// Wire sample loader to show interstitial when opening created sample
els.btnSample.addEventListener('click', ()=>{
  const sampleTeams = ['Alphas','Betas']
  const t = { id: uid(), name: 'College Cup (Sample)', type:'round-robin', teams: sampleTeams.map(n=>({id:uid(),name:n})), fixtures: [] }
  t.fixtures = generateRoundRobin(t.teams)
  state.tournaments.push(t); saveData(state)
  showInterstitial(()=>{ activeId = t.id; render() })
})

// Helper to mark plan locally (for tests or demo)
let currentPlan = 'free' // 'free' | 'pro' | 'club'
function markPlanLocal(plan){
  localStorage.setItem('plan_demo', plan)
  currentPlan = plan
  isPro = (plan === 'pro' || plan === 'club')
  setProUI()
}

// convenience: mark pro
function markProLocal(){
  markPlanLocal('pro')
}

// Fix: avoid top-level await (not loaded as module in page). Use promise-based init.
detectProStatus().catch(()=>{})
render()

// Expose for debugging
window.APP = {state, saveData, loadData, generateRoundRobin, generateKnockout, detectProStatus, markProLocal}
