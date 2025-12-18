// Minimal in-memory DB implementation to support tests without native sqlite
const users = []
const tournaments = []

function prepare(sql){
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
  if(lower.startsWith('select id, username, plan, plan_expires from users where id')){
    return { get: (id) => { const u = users.find(x => x.id === id); if(!u) return undefined; return { id: u.id, username: u.username, plan: u.plan, plan_expires: u.plan_expires } } }
  }
  if(lower.startsWith('select count(*)')){
    return { get: (owner_id, since) => ({ c: tournaments.filter(t => t.owner_id === owner_id && t.created_at >= since).length }) }
  }
  if(lower.startsWith('update users set plan')){
    return { run: (plan, expires, id) => { const u = users.find(x => x.id === id); if(u){ u.plan = plan; u.plan_expires = expires } } }
  }
  // fallback
  return { run: ()=>{}, get: ()=>undefined, all: ()=>[] }
}

module.exports = { prepare }