const request = require('supertest')
const bcrypt = require('bcrypt')
const jwt = require('jsonwebtoken')

// Mock an in-memory DB to avoid native sqlite build during tests
const users = []
const tournaments = []
const dbMock = {
  prepare: (sql) => {
    const lower = sql.toLowerCase()
    if(lower.startsWith('select * from users where username')){
      return { get: (username) => users.find(u => u.username === username) }
    }
    if(lower.startsWith('select * from users where id')){
      return { get: (id) => users.find(u => u.id === id) }
    }
    if(lower.startsWith('insert into users')){
      return { run: (username, password, plan) => { const id = users.length + 1; users.push({id, username, password, plan}); return { lastInsertRowid: id } } }
    }
    if(lower.startsWith('delete from users')){
      return { run: (username) => { const idx = users.findIndex(u => u.username === username); if(idx>=0) users.splice(idx,1); } }
    }
    if(lower.startsWith('delete from tournaments')){
      return { run: (id) => { const idx = tournaments.findIndex(t => t.id === id); if(idx>=0) tournaments.splice(idx,1); } }
    }
    if(lower.startsWith('insert into tournaments')){
      return { run: (id, name, type, payload, owner_id, created_at) => { tournaments.push({id, name, type, payload, owner_id, created_at}); } }
    }
    if(lower.startsWith('select * from tournaments where id')){
      return { get: (id) => tournaments.find(t => t.id === id) }
    }
    if(lower.startsWith('update users set plan')){
      return { run: (plan, expires, id) => { const u = users.find(x => x.id === id); if(u){ u.plan = plan; u.plan_expires = expires } } }
    }
    if(lower.startsWith('select * from users where username = ?')){
      return { get: (username) => users.find(u => u.username === username) }
    }
    if(lower.startsWith('select * from users where id = ?')){
      return { get: (id) => users.find(u => u.id === id) }
    }
    // default stub
    return { run: ()=>{}, get: ()=>undefined, all: ()=>[] }
  }
}

// inject mock for db module
jest.mock('../db', () => dbMock)
const db = require('../db')
const app = require('../index')

const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret_change_me'

beforeAll(async ()=>{
  // create a test user
  const pw = await bcrypt.hash('pw123', 8)
  // clean
  const existing = users.findIndex(u => u.username === 'test_result')
  if(existing >= 0) users.splice(existing,1)
  // insert
  db.prepare('INSERT INTO users (username, password, plan) VALUES (?,?,?)').run('test_result', pw, 'free')
  const row = db.prepare('SELECT * FROM users WHERE username = ?').get('test_result')
  // create a tournament owned by this user
  db.prepare('DELETE FROM tournaments WHERE id = ?').run('tres1')
  const tournament = { id: 'tres1', name: 'TestRes', type: 'round-robin', teams: [{ id: 't1', name: 'A' }, { id: 't2', name: 'B' }], fixtures: [{ id: 'f1', home: 't1', away: 't2', round: 1, played: false }] }
  db.prepare('INSERT INTO tournaments (id,name,type,payload,owner_id,created_at) VALUES (?,?,?,?,?,?)').run(tournament.id, tournament.name, tournament.type, JSON.stringify(tournament), row.id, Math.floor(Date.now()/1000))
})

afterAll(()=>{
  // cleanup
  db.prepare('DELETE FROM tournaments WHERE id = ?').run('tres1')
  db.prepare('DELETE FROM users WHERE username = ?').run('test_result')
})

describe('POST /api/tournaments/:id/result', ()=>{
  it('returns 400 if payload invalid (missing fixtureId)', async ()=>{
    const row = db.prepare('SELECT * FROM users WHERE username = ?').get('test_result')
    const token = jwt.sign({sub: row.id, username: row.username}, JWT_SECRET)
    const res = await request(app).post('/api/tournaments/tres1/result').set('Authorization', `Bearer ${token}`).send({ scoreHome: 1, scoreAway: 0 })
    expect(res.status).toBe(400)
    expect(res.body.error).toBe('invalid payload')
  })

  it('returns 400 for negative scores', async ()=>{
    const row = db.prepare('SELECT * FROM users WHERE username = ?').get('test_result')
    const token = jwt.sign({sub: row.id, username: row.username}, JWT_SECRET)
    const res = await request(app).post('/api/tournaments/tres1/result').set('Authorization', `Bearer ${token}`).send({ fixtureId: 'f1', scoreHome: -1, scoreAway: 0 })
    expect(res.status).toBe(400)
  })

  it('accepts valid scores and updates standings payload', async ()=>{
    const row = db.prepare('SELECT * FROM users WHERE username = ?').get('test_result')
    const token = jwt.sign({sub: row.id, username: row.username}, JWT_SECRET)
    const res = await request(app).post('/api/tournaments/tres1/result').set('Authorization', `Bearer ${token}`).send({ fixtureId: 'f1', scoreHome: 2, scoreAway: 1 })
    expect(res.status).toBe(200)
    const trow = db.prepare('SELECT * FROM tournaments WHERE id = ?').get('tres1')
    const payload = JSON.parse(trow.payload)
    const f = payload.fixtures.find(x=>x.id==='f1')
    expect(f.played).toBeTruthy()
    expect(f.scoreHome).toBe(2)
    expect(f.scoreAway).toBe(1)
  })
})


describe('Plan & limits enforcement', ()=>{
  it('blocks Free users from creating more than 1 tournament per 30 days and limits teams to 2', async ()=>{
    // create a free user
    db.prepare('DELETE FROM users WHERE username = ?').run('free_user')
    const pw = await bcrypt.hash('pw',8)
    db.prepare('INSERT INTO users (username, password, plan) VALUES (?,?,?)').run('free_user', pw, 'free')
    const row = db.prepare('SELECT * FROM users WHERE username = ?').get('free_user')
    const token = jwt.sign({sub: row.id, username: row.username}, JWT_SECRET)

    // create first tournament (2 teams) - should succeed
    const t1 = { id: 'f_t1', name: 'First', type: 'round-robin', teams: [{id:'a',name:'A'},{id:'b',name:'B'}], fixtures: [] }
    let res = await request(app).post('/api/tournaments').set('Authorization', `Bearer ${token}`).send(t1)
    expect(res.status).toBe(200)

    // create second tournament - should be blocked (monthly limit)
    const t2 = { id: 'f_t2', name: 'Second', type: 'round-robin', teams: [{id:'c',name:'C'},{id:'d',name:'D'}], fixtures: [] }
    res = await request(app).post('/api/tournaments').set('Authorization', `Bearer ${token}`).send(t2)
    expect(res.status).toBe(402)

    // attempt to create with 3 teams - should be blocked due to team limit
    const t3 = { id: 'f_t3', name: 'Third', type: 'round-robin', teams: [{id:'a'},{id:'b'},{id:'c'}], fixtures: [] }
    res = await request(app).post('/api/tournaments').set('Authorization', `Bearer ${token}`).send(t3)
    expect(res.status).toBe(400)
  })

  it('allows Pro users up to their limits', async ()=>{
    db.prepare('DELETE FROM users WHERE username = ?').run('pro_user')
    const pw = await bcrypt.hash('pw',8)
    db.prepare('INSERT INTO users (username, password, plan) VALUES (?,?,?)').run('pro_user', pw, 'pro')
    const row = db.prepare('SELECT * FROM users WHERE username = ?').get('pro_user')
    const token = jwt.sign({sub: row.id, username: row.username}, JWT_SECRET)

    // create two tournaments (both should succeed, Pro allows up to 10)
    const t1 = { id: 'p_t1', name: 'P1', type: 'round-robin', teams: [{id:'a',name:'A'},{id:'b',name:'B'}], fixtures: [] }
    const t2 = { id: 'p_t2', name: 'P2', type: 'round-robin', teams: [{id:'c',name:'C'},{id:'d',name:'D'},{id:'e',name:'E'},{id:'f',name:'F'}], fixtures: [] }
    let res = await request(app).post('/api/tournaments').set('Authorization', `Bearer ${token}`).send(t1)
    expect(res.status).toBe(200)
    res = await request(app).post('/api/tournaments').set('Authorization', `Bearer ${token}`).send(t2)
    expect(res.status).toBe(200)

    // attempt to create tournament with 5 teams (above Pro limit 4)
    const t3 = { id: 'p_t3', name: 'P3', type: 'round-robin', teams: [{id:'a'},{id:'b'},{id:'c'},{id:'d'},{id:'e'}], fixtures: [] }
    res = await request(app).post('/api/tournaments').set('Authorization', `Bearer ${token}`).send(t3)
    expect(res.status).toBe(400)
  })
})