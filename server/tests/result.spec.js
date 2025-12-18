const request = require('supertest')
const app = require('../index')

const TEST_KEY = process.env.TEST_KEY || 'dev_test_key'

describe('Result Submission Validation', () => {
  const username = 'test_result_user'
  const password = 'pw123'
  const tournId = 'tourn_res_1'

  beforeAll(async () => {
    // create test user via test endpoint
    await request(app)
      .post('/test/create-user')
      .set('x-test-key', TEST_KEY)
      .send({ username, password, plan: 'free' })
  })

  test('valid submission updates fixture', async () => {
    // login
    const login = await request(app).post('/api/auth/login').send({ username, password }).expect(200)
    const token = login.body.token

    // create tournament with a fixture
    const tournament = {
      id: tournId,
      name: 'R1',
      type: 'round-robin',
      teams: [{ id: 't1', name: 'A' }, { id: 't2', name: 'B' }],
      fixtures: [{ id: 'f1', home: 't1', away: 't2', round: 1, played: false }]
    }

    await request(app).post('/api/tournaments').set('Authorization', `Bearer ${token}`).send(tournament).expect(200)

    // submit a valid result
    await request(app).post(`/api/tournaments/${tournId}/result`)
      .set('Authorization', `Bearer ${token}`)
      .send({ fixtureId: 'f1', scoreHome: 2, scoreAway: 1 })
      .expect(200)

    // fetch tournament and verify
    const res = await request(app).get(`/api/tournaments/${tournId}`).set('Authorization', `Bearer ${token}`).expect(200)
    const f = res.body.payload.fixtures.find(x => x.id === 'f1')
    expect(f).toBeDefined()
    expect(f.played).toBe(true)
    expect(f.scoreHome).toBe(2)
    expect(f.scoreAway).toBe(1)
  })

  test('invalid payloads return 400', async () => {
    const login = await request(app).post('/api/auth/login').send({ username, password }).expect(200)
    const token = login.body.token

    // missing fixtureId
    await request(app).post(`/api/tournaments/${tournId}/result`)
      .set('Authorization', `Bearer ${token}`)
      .send({ scoreHome: 1, scoreAway: 0 })
      .expect(400)

    // negative score
    await request(app).post(`/api/tournaments/${tournId}/result`)
      .set('Authorization', `Bearer ${token}`)
      .send({ fixtureId: 'f1', scoreHome: -1, scoreAway: 0 })
      .expect(400)

    // non-integer score
    await request(app).post(`/api/tournaments/${tournId}/result`)
      .set('Authorization', `Bearer ${token}`)
      .send({ fixtureId: 'f1', scoreHome: 'abc', scoreAway: '0' })
      .expect(400)
  })
})