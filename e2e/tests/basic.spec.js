const { test, expect } = require('@playwright/test')
const axios = require('axios')

const TEST_KEY = process.env.TEST_KEY || 'dev_test_key'
const BACKEND = process.env.BACKEND_URL || 'http://localhost:3000'
const FRONTEND = process.env.FRONTEND_URL || 'http://localhost:5174'

test.describe('Core flows', () => {
  test.beforeEach(async ({ page }) => {
    // ensure starting at frontend
    await page.goto(FRONTEND)
  })

  test('create user, login, enforce monthly limit and upgrade', async ({ page }) => {
    const username = 'e2e_user'
    const password = 'pass123'
    // create test user
    await axios.post(`${BACKEND}/test/create-user`, { username, password, plan: 'free' }, { headers: { 'X-TEST-KEY': TEST_KEY } })

    // open login
    await page.click('text=Connect / Login')
    await page.fill('input[placeholder="Backend URL (http://localhost:3000)"]', BACKEND).catch(()=>{})
    await page.fill('input[aria-label="Username"]', username).catch(()=>{})
    await page.fill('input[aria-label="Password"]', password).catch(()=>{})
    await page.click('text=Login')

    // wait for login to reflect
    await page.waitForSelector(`text=${username}`, { timeout: 5000 })

    // create first tournament
    await page.click('text=New Tournament')
    await page.fill('input[placeholder="Title"]', 'T1')
    await page.fill('textarea[placeholder="one per line"]', 'A\nB')
    await page.click('text=Create')

    await expect(page.locator('text=T1')).toBeVisible()

    // attempt to create second tournament and dismiss upgrade confirm
    page.on('dialog', async dlg => {
      if(dlg.type() === 'confirm') await dlg.dismiss()
      else await dlg.accept()
    })

    await page.click('text=New Tournament')
    await page.fill('input[placeholder="Title"]', 'T2')
    await page.fill('textarea[placeholder="one per line"]', 'C\nD')
    await page.click('text=Create')

    // verify alert with create failed message (accept legacy or current phrasing)
    const alertMsg = await page.waitForEvent('dialog', { timeout: 3000 }).then(d => d.message()).catch(()=>null)
    expect(alertMsg).not.toBeNull()
    expect(alertMsg).toMatch(/Create failed|Monthly limit reached|monthly limit/i)

    // attempt to create a tournament with 3 teams (should be blocked for free)
    let caught = null
    page.on('dialog', async dlg => { caught = dlg.message(); await dlg.dismiss() })
    await page.click('text=New Tournament')
    await page.fill('input[placeholder="Title"]', 'T3')
    await page.fill('textarea[placeholder="one per line"]', 'A\nB\nC')
    await page.click('text=Create')
    await page.waitForTimeout(200)
    expect(caught).toContain('Team limit')

    // force-upgrade the user via test endpoint
    await axios.post(`${BACKEND}/test/force-upgrade`, { username }, { headers: { 'X-TEST-KEY': TEST_KEY } })

    // notify frontend to refresh plan status (detectProStatus will hide ads)
    await page.evaluate(()=> window.APP && window.APP.detectProStatus && window.APP.detectProStatus())

    // try create again with 3 teams now that it's Pro
    await page.click('text=New Tournament')
    await page.fill('input[placeholder="Title"]', 'T3')
    await page.fill('textarea[placeholder="one per line"]', 'A\nB\nC')
    await page.click('text=Create')
    await expect(page.locator('text=T3')).toBeVisible()

    // verify bottom ad is hidden for Pro
    await expect(page.locator('#ad-bottom')).toHaveAttribute('aria-hidden', 'true')
    // verify No Ads badge is visible
    await expect(page.locator('#pro-badge')).toBeVisible()
  })

  test('regenerate fixtures and submit result updates standings', async ({ page }) => {
    // pick T2
    await page.click('text=T2')
    // regenerate fixtures
    await page.click('text=Regenerate Fixtures')
    // wait for fixture entry
    const saveBtn = page.locator('button', { hasText: 'Save' })
    await expect(saveBtn).toHaveCountGreaterThan(0)
    // fill first fixture scores
    const firstH = page.locator('input[placeholder="H"]').first()
    const firstA = page.locator('input[placeholder="A"]').first()
    await firstH.fill('2')
    await firstA.fill('1')
    await saveBtn.first().click()

    // check standings show a team with 3 points
    await expect(page.locator('text=Pts').first()).toBeVisible()
    const pointsText = await page.locator('table').locator('td').filter({ hasText: '3' }).first().textContent().catch(()=>null)
    expect(pointsText).not.toBeNull()
  })

  test('bottom ad dismiss persists for 7 days and restores after expiry', async ({ page }) => {
    // ensure ad is visible when not Pro and not dismissed
    await page.evaluate(()=>{ localStorage.removeItem('ad_hide_until'); localStorage.removeItem('isPro_demo'); })
    await page.reload()
    await expect(page.locator('#ad-bottom')).toBeVisible()

    // dismiss ad
    await page.click('#ad-close')
    await expect(page.locator('#ad-bottom')).toHaveAttribute('aria-hidden', 'true')

    // set hide_until in the past and reload to ensure ad shows again
    const past = Date.now() - (2*24*3600*1000)
    await page.evaluate((p)=> localStorage.setItem('ad_hide_until', String(p)), past)
    await page.reload()
    await expect(page.locator('#ad-bottom')).toHaveAttribute('aria-hidden', 'false')
  })

  test('result submission validation (invalid payloads)', async ({ page }) => {
    const username = 'e2e_result_user'
    const password = 'pw123'

    // create user and login via API
    await axios.post(`${BACKEND}/test/create-user`, { username, password, plan: 'free' }, { headers: { 'X-TEST-KEY': TEST_KEY } })
    const login = await axios.post(`${BACKEND}/api/auth/login`, { username, password })
    const token = login.data.token

    // create a tournament directly
    const tournament = { id: 'tres1', name: 'TestRes', type: 'round-robin', teams: [{ id: 't1', name: 'A' }, { id: 't2', name: 'B' }], fixtures: [{ id: 'f1', home: 't1', away: 't2', round: 1, played: false }] }
    await axios.post(`${BACKEND}/api/tournaments`, tournament, { headers: { Authorization: `Bearer ${token}` } })

    // missing fixtureId
    try{
      await axios.post(`${BACKEND}/api/tournaments/${tournament.id}/result`, { scoreHome: 1, scoreAway: 0 }, { headers: { Authorization: `Bearer ${token}` } })
      throw new Error('expected 400')
    }catch(err){
      expect(err.response.status).toBe(400)
      expect(err.response.data.error).toBe('invalid payload')
    }

    // negative score
    try{
      await axios.post(`${BACKEND}/api/tournaments/${tournament.id}/result`, { fixtureId: 'f1', scoreHome: -1, scoreAway: 0 }, { headers: { Authorization: `Bearer ${token}` } })
      throw new Error('expected 400')
    }catch(err){
      expect(err.response.status).toBe(400)
      expect(err.response.data.error).toBe('invalid payload')
    }

    // Also assert interstitial appears when selecting a tournament and pricing modal toggles
    await page.goto(FRONTEND)
    // create a small tournament in local storage via script
    await page.evaluate(()=>{
      localStorage.setItem('tournaments_v1', JSON.stringify({tournaments:[{id:'local1', name:'Local Test', type:'round-robin', teams:[{id:'a',name:'A'},{id:'b',name:'B'}], fixtures:[{id:'f1',home:'a',away:'b',round:1,played:false}] }] }))
    })
    await page.reload()
    // click on the tournament, expect the interstitial to appear
    await page.click('li:has-text("Local Test")')
    await page.waitForSelector('#interstitial-ad:not(.hidden)', { timeout: 2000 })
    // skip the interstitial
    await page.click('#interstitial-ad .skip')
    await page.waitForSelector('#interstitial-ad.hidden', { timeout: 2000 })

    // open pricing modal
    await page.click('button#btn-pricing')
    await page.waitForSelector('#pricing-modal:not(.hidden)')
    await page.click('#close-pricing')
    await page.waitForSelector('#pricing-modal.hidden')

  })
})