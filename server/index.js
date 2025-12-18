const express = require('express')
const bodyParser = require('body-parser')
const cors = require('cors')
const bcrypt = require('bcrypt')
const jwt = require('jsonwebtoken')
const db = process.env.USE_INMEM_DB ? require('./db-memory') : require('./db')

const helmet = require('helmet')
const rateLimit = require('express-rate-limit')
const { body, validationResult } = require('express-validator')
const morgan = require('morgan')

const app = express()
// Security & logging
app.use(helmet())
app.use(morgan('combined'))

// CORS origin whitelist
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '').split(',').map(s=>s.trim()).filter(Boolean)
app.use(cors({ origin: ALLOWED_ORIGINS.length ? ALLOWED_ORIGINS : true }))

// body parser
app.use(bodyParser.json())

// Basic rate limiters
const authLimiter = rateLimit({ windowMs: 60*1000, max: 10, message: 'Too many auth attempts, try later' })
const generalLimiter = rateLimit({ windowMs: 1000, max: 60 })
app.use('/api/auth', authLimiter)
app.use('/api/', generalLimiter)

const JWT_SECRET = process.env.JWT_SECRET || 'dev_secret_change_me'
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY || '')
const DOMAIN = process.env.DOMAIN || 'http://localhost:5174'

function nowSeconds(){ return Math.floor(Date.now()/1000) }

// Seed an admin user if not present
const seedAdmin = async () => {
  const row = db.prepare('SELECT * FROM users WHERE username = ?').get('admin')
  if(!row){
    const hash = await bcrypt.hash('admin', 10)
    db.prepare('INSERT INTO users (username, password, plan) VALUES (?,?,?)').run('admin', hash, 'pro')
    console.log('Seeded admin / password: admin (pro plan)')
  }
}
seedAdmin()

// Auth endpoints
app.post('/api/auth/login',
  body('username').isString().isLength({min:3, max:64}),
  body('password').isString().isLength({min:3, max:128}),
  async (req, res) => {
    const errors = validationResult(req)
    if(!errors.isEmpty()) return res.status(400).json({error:'invalid input', details: errors.array()})
    const {username, password} = req.body
    const row = db.prepare('SELECT * FROM users WHERE username = ?').get(username)
    if(!row) return res.status(401).json({error:'invalid creds'})
    const ok = await bcrypt.compare(password, row.password)
    if(!ok) return res.status(401).json({error:'invalid creds'})
    const token = jwt.sign({sub: row.id, username}, JWT_SECRET, {expiresIn:'8h'})
    res.json({token, username})
  })

// simple auth middleware
function auth(req, res, next){
  const authHeader = req.headers.authorization
  if(!authHeader) return res.status(401).json({error:'missing token'})
  const token = authHeader.split(' ')[1]
  try{ const payload = jwt.verify(token, JWT_SECRET); req.user = payload; next() } catch(e) { return res.status(401).json({error:'invalid token'}) }
}

// helper schedulers
function generateRoundRobin(teams){
  const list = teams.slice(); if(list.length < 2) return []
  if(list.length % 2 === 1) list.push({id:'bye', name:'BYE'})
  const m = list.length; const rounds = []
  for(let r=0;r<m-1;r++){
    for(let i=0;i<m/2;i++){ const a=list[i], b=list[m-1-i]; if(a.id!=='bye' && b.id!=='bye') rounds.push({id:Date.now().toString(36)+Math.random().toString(36).slice(2,6), home:a.id, away:b.id, round:r+1, played:false}) }
    list.splice(1,0,list.pop())
  }
  return rounds
}
function generateKnockout(teams){
  const slots = teams.slice(); const n = slots.length
  const nextPow2 = Math.pow(2, Math.ceil(Math.log2(n))); const byes = nextPow2 - n
  for(let i=0;i<byes;i++) slots.push({id:'bye-'+i,name:'BYE'})
  const m=slots.length; const matches = []
  for(let i=0;i<m/2;i++){ const a=slots[i], b=slots[m-1-i]; matches.push({id:Date.now().toString(36)+Math.random().toString(36).slice(2,6), home:a.id, away:b.id, round:1, played:false}) }
  return matches
}

// user info
app.get('/api/me', auth, (req,res)=>{
  const row = db.prepare('SELECT id, username, plan, plan_expires FROM users WHERE id = ?').get(req.user.sub)
  if(!row) return res.status(404).json({error:'not found'})
  res.json(row)
})

// helper to map plan id to plan name and price
function parsePlanId(planId){
  // accepted planId: 'pro_month', 'club_month', 'free'
  if(!planId) return null
  const name = String(planId).split('_')[0]
  if(['free','pro','club'].includes(name)) return name
  return null
}

// billing: upgrade via checkout session
app.post('/api/billing/create-checkout-session', auth, async (req,res)=>{
  if(!process.env.STRIPE_SECRET_KEY) return res.status(500).json({error:'Stripe not configured'})
  const planId = req.body && req.body.plan
  const planName = parsePlanId(planId) || 'pro'
  const prices = { pro: {amount: 19900, currency: 'inr', label: 'Pro — 30 days'}, club: {amount: 49900, currency:'inr', label:'Club — 30 days'} }
  if(planName === 'free') return res.status(400).json({error:'free plan does not require checkout'})
  const price = prices[planName] || prices.pro
  try{
    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'],
      mode: 'payment',
      line_items: [{
        price_data: { currency: price.currency, product_data: { name: `${price.label}` }, unit_amount: price.amount },
        quantity: 1
      }],
      success_url: `${DOMAIN}/?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${DOMAIN}/billing/cancel`,
      metadata: { userId: req.user.sub, plan: planName }
    })
    res.json({url: session.url})
  }catch(e){ console.error('checkout error', e); res.status(500).json({error:'checkout failed'}) }
})

// simple mock upgrade endpoint (kept for convenience)
app.post('/api/billing/upgrade', auth, (req,res)=>{
  const planId = req.body && req.body.plan
  const plan = parsePlanId(planId) || 'pro'
  const expires = nowSeconds() + 30*24*3600 // 30 days
  db.prepare('UPDATE users SET plan = ?, plan_expires = ? WHERE id = ?').run(plan, expires, req.user.sub)
  res.json({ok:true, plan, plan_expires: expires})
})

// webhook endpoint for Stripe
app.post('/webhook', express.raw({type: 'application/json'}), (req,res)=>{
  const sig = req.headers['stripe-signature']
  if(!process.env.STRIPE_WEBHOOK_SECRET) return res.status(500).send('webhook not configured')
  try{
    const event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET)
    if(event.type === 'checkout.session.completed'){
      const session = event.data.object
      const userId = session.metadata?.userId
      if(userId){
        const expires = nowSeconds() + 30*24*3600
        db.prepare('UPDATE users SET plan = ?, plan_expires = ? WHERE id = ?').run('pro', expires, userId)
        console.log('Upgraded user', userId)
      }
    }
    res.json({received:true})
  }catch(err){ console.error('Webhook error', err.message); res.status(400).send(`Webhook error: ${err.message}`) }
})

// tournaments CRUD (protected, per-user)
app.get('/api/tournaments', auth, (req, res)=>{
  const rows = db.prepare('SELECT id, name, type, created_at FROM tournaments WHERE owner_id = ? ORDER BY created_at DESC').all(req.user.sub)
  res.json(rows)
})
app.get('/api/tournaments/:id', auth, (req,res)=>{
  const row = db.prepare('SELECT * FROM tournaments WHERE id = ? AND owner_id = ?').get(req.params.id, req.user.sub)
  if(!row) return res.status(404).json({error:'not found'})
  res.json({id:row.id, name:row.name, type:row.type, payload: JSON.parse(row.payload), created_at: row.created_at})
})
app.post('/api/tournaments', auth,
  body('id').isString().isLength({min:3}),
  body('name').isString().optional().isLength({min:1, max:200}),
  body('type').isIn(['round-robin','knockout']).optional(),
  body('teams').isArray({min:2}),
  async (req,res)=>{
    const errors = validationResult(req)
    if(!errors.isEmpty()) return res.status(400).json({error:'invalid payload', details: errors.array()})
      const t = req.body
    // check user's plan and limit
    const user = db.prepare('SELECT id, plan, plan_expires FROM users WHERE id = ?').get(req.user.sub)
    const plan = user?.plan || 'free'
    const planLimits = { free: { monthly:1, teams:2 }, pro: { monthly:10, teams:4 }, club: { monthly:20, teams:16 } }
    const limits = planLimits[plan] || planLimits.free

    // team count check
    if(!Array.isArray(t.teams) || t.teams.length < 2) return res.status(400).json({error:'invalid teams'})
    if(t.teams.length > limits.teams) return res.status(400).json({error:'team limit exceeded', message: `Max ${limits.teams} teams allowed for ${plan} plan`})

    const thirtyDaysAgo = nowSeconds() - 30*24*3600
    const countRow = db.prepare('SELECT COUNT(*) as c FROM tournaments WHERE owner_id = ? AND created_at >= ?').get(req.user.sub, thirtyDaysAgo)
    const createdCount = countRow?.c || 0
    if(createdCount >= limits.monthly){
      return res.status(402).json({error:'monthly limit reached', message:`${plan} plan allows ${limits.monthly} tournaments per 30 days. Upgrade to create more.`})
    }

    const stmt = db.prepare('INSERT OR REPLACE INTO tournaments (id,name,type,payload,owner_id,created_at) VALUES (?,?,?,?,?,?)')
    stmt.run(t.id, t.name || 'Untitled', t.type || 'round-robin', JSON.stringify(t), req.user.sub, nowSeconds())
    res.json({ok:true, id:t.id})
})

// submit a result for a fixture
app.post('/api/tournaments/:id/result', auth,
  body('fixtureId').isString().isLength({min:1}),
  body('scoreHome').isInt({min:0}),
  body('scoreAway').isInt({min:0}),
  (req,res)=>{
    const errors = validationResult(req)
    if(!errors.isEmpty()) return res.status(400).json({error:'invalid payload', details: errors.array()})
    const {fixtureId, scoreHome, scoreAway} = req.body
    const row = db.prepare('SELECT * FROM tournaments WHERE id = ? AND owner_id = ?').get(req.params.id, req.user.sub)
    if(!row) return res.status(404).json({error:'not found'})
    const payload = JSON.parse(row.payload)
    const f = payload.fixtures.find(x => x.id === fixtureId)
    if(!f) return res.status(404).json({error:'fixture not found'})
    f.scoreHome = parseInt(scoreHome||0,10); f.scoreAway = parseInt(scoreAway||0,10); f.played = true
    db.prepare('UPDATE tournaments SET payload = ? WHERE id = ?').run(JSON.stringify(payload), req.params.id)
    res.json({ok:true})
})

// regenerate fixtures server-side
app.post('/api/tournaments/:id/regenerate', auth, (req,res)=>{
  const row = db.prepare('SELECT * FROM tournaments WHERE id = ? AND owner_id = ?').get(req.params.id, req.user.sub)
  if(!row) return res.status(404).json({error:'not found'})
  const payload = JSON.parse(row.payload)
  if(payload.type === 'round-robin') payload.fixtures = generateRoundRobin(payload.teams)
  else if(payload.type === 'knockout') payload.fixtures = generateKnockout(payload.teams)
  db.prepare('UPDATE tournaments SET payload = ? WHERE id = ?').run(JSON.stringify(payload), req.params.id)
  res.json({ok:true, fixtures: payload.fixtures})
})

app.delete('/api/tournaments/:id', auth, (req,res)=>{
  db.prepare('DELETE FROM tournaments WHERE id = ? AND owner_id = ?').run(req.params.id, req.user.sub)
  res.json({ok:true})
})

// health check
app.get('/health', (req,res)=> res.json({ok:true, uptime: process.uptime()}))

// --- Test-only helpers (for E2E) ---
const TEST_KEY = process.env.TEST_KEY || 'dev_test_key'

// Create a test user (username, password, plan)
app.post('/test/create-user', async (req,res)=>{
  const key = req.headers['x-test-key']
  if(key !== TEST_KEY) return res.status(401).json({error:'unauthorized'})
  const {username, password, plan} = req.body
  if(!username || !password) return res.status(400).json({error:'username & password required'})
  const hash = await bcrypt.hash(password, 10)
  try{
    db.prepare('INSERT INTO users (username, password, plan) VALUES (?,?,?)').run(username, hash, plan || 'free')
    return res.json({ok:true})
  }catch(e){
    return res.status(400).json({error:'could not create user', detail: e.message})
  }
})

// Force-upgrade a user by username (test only)
app.post('/test/force-upgrade', (req,res)=>{
  const key = req.headers['x-test-key']
  if(key !== TEST_KEY) return res.status(401).json({error:'unauthorized'})
  const {username} = req.body
  if(!username) return res.status(400).json({error:'username required'})
  const row = db.prepare('SELECT id FROM users WHERE username = ?').get(username)
  if(!row) return res.status(404).json({error:'user not found'})
  const expires = nowSeconds() + 30*24*3600
  db.prepare('UPDATE users SET plan = ?, plan_expires = ? WHERE id = ?').run('pro', expires, row.id)
  return res.json({ok:true, plan_expires: expires})
})

if (require.main === module) {
  const PORT = process.env.PORT || 3000
  app.listen(PORT, ()=> console.log('Server running on', PORT))
}

module.exports = app
