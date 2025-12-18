// Simple test runner using node fetch and the in-memory DB to avoid native deps
process.env.USE_INMEM_DB = '1'
process.env.TEST_KEY = process.env.TEST_KEY || 'dev_test_key'

const app = require('./index')
const jwt = require('jsonwebtoken')

const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret_change_me'

async function run(){
  const server = app.listen(0)
  const port = server.address().port
  const base = `http://127.0.0.1:${port}`
  console.log('Test server running on', base)

  // helper
  const fetchJson = async (path, opts={}) => {
    const res = await fetch(base+path, opts)
    const text = await res.text()
    let body = text
    try{ body = JSON.parse(text) }catch(e){}
    return { status: res.status, body }
  }

  // create user
  let r = await fetchJson('/test/create-user', { method: 'POST', headers: {'Content-Type':'application/json', 'X-TEST-KEY': process.env.TEST_KEY}, body: JSON.stringify({ username: 'tst', password: 'pw', plan: 'free' }) })
  console.log('create-user', r.status, r.body)
  if(r.status !== 200){ console.error('create-user failed'); process.exit(2) }

  // login
  r = await fetchJson('/api/auth/login', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ username: 'tst', password: 'pw' }) })
  console.log('login', r.status)
  if(r.status !== 200){ console.error('login failed'); process.exit(3) }
  const token = r.body.token

  // create tournament
  const tournament = { id: 'tres1', name: 'TestRes', type: 'round-robin', teams: [{ id: 't1', name: 'A' }, { id: 't2', name: 'B' }], fixtures: [{ id: 'f1', home: 't1', away: 't2', round: 1, played: false }] }
  r = await fetchJson('/api/tournaments', { method: 'POST', headers: {'Content-Type':'application/json', Authorization: `Bearer ${token}`}, body: JSON.stringify(tournament) })
  console.log('create tournament', r.status, r.body)
  if(r.status !== 200){ console.error('create tournament failed'); process.exit(4) }

  // missing fixtureId -> expect 400
  r = await fetchJson(`/api/tournaments/${tournament.id}/result`, { method: 'POST', headers: {'Content-Type':'application/json', Authorization: `Bearer ${token}`}, body: JSON.stringify({ scoreHome: 1, scoreAway: 0 }) })
  console.log('missing fixtureId ->', r.status, r.body)
  if(r.status !== 400) { console.error('expected 400 for missing fixtureId'); process.exit(5) }

  // negative score
  r = await fetchJson(`/api/tournaments/${tournament.id}/result`, { method: 'POST', headers: {'Content-Type':'application/json', Authorization: `Bearer ${token}`}, body: JSON.stringify({ fixtureId: 'f1', scoreHome: -1, scoreAway: 0 }) })
  console.log('negative score ->', r.status)
  if(r.status !== 400) { console.error('expected 400 for negative score'); process.exit(6) }

  // valid score
  r = await fetchJson(`/api/tournaments/${tournament.id}/result`, { method: 'POST', headers: {'Content-Type':'application/json', Authorization: `Bearer ${token}`}, body: JSON.stringify({ fixtureId: 'f1', scoreHome: 2, scoreAway: 1 }) })
  console.log('valid score ->', r.status, r.body)
  if(r.status !== 200) { console.error('expected 200 for valid score'); process.exit(7) }

  console.log('All tests passed ✅')
  server.close()
}

run().catch(err=>{ console.error('Test run failed', err); process.exit(1) })