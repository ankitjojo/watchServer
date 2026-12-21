import { startTestMongo, type TestMongo } from '../../helpers/memoryMongo.js';
import { ADMIN, csrfFor, startTestApp, type TestApp } from '../../helpers/testApp.js';

let mongo: TestMongo;
let t: TestApp;

beforeAll(async () => {
  mongo = await startTestMongo();
  t = await startTestApp({ mongo });
}, 180_000);

afterAll(async () => {
  await mongo.stop();
});

describe('recipients pages', () => {
  it('creates a recipient, lists it, and rejects a duplicate email with a field error', async () => {
    const admin = await t.loginAs(ADMIN);
    const token = await csrfFor(admin, '/recipients/new');
    await admin
      .post('/recipients/new')
      .type('form')
      .send({ _csrf: token, name: 'Ops', email: 'ops@test.local', type: 'NORMAL', isActive: 'on' })
      .expect(303);
    const list = await admin.get('/recipients');
    expect(list.text).toContain('ops@test.local');
    const dup = await admin
      .post('/recipients/new')
      .type('form')
      .send({ _csrf: token, name: 'Ops 2', email: 'OPS@test.local', type: 'NORMAL', isActive: 'on' });
    expect(dup.status).toBe(409);
    expect(dup.text).toContain('already exists');
    expect(dup.text).toContain('Ops 2');
  });

  it('shows validation errors and keeps the entered values', async () => {
    const admin = await t.loginAs(ADMIN);
    const token = await csrfFor(admin, '/recipients/new');
    const res = await admin
      .post('/recipients/new')
      .type('form')
      .send({ _csrf: token, name: 'Keep Me', email: 'not-an-email', type: 'NORMAL', isActive: 'on' });
    expect(res.status).toBe(400);
    expect(res.text).toContain('must be a valid email address');
    expect(res.text).toContain('Keep Me');
  });

  it('shows the Master badge, never deletes a master, and keeps one active master (acceptance 10, TD-41)', async () => {
    // Own database, so "the last active master" is exactly the one created here.
    const own = await startTestApp({ mongo });
    const admin = await own.loginAs(ADMIN);
    const boss = await own.services.recipients.create({
      name: 'Boss',
      email: 'boss@test.local',
      type: 'MASTER',
      isActive: true,
    });
    expect((await admin.get('/recipients')).text).toContain('badge-master');
    const token = await csrfFor(admin, '/recipients');
    const edit = (id: string, body: Record<string, string>) =>
      admin
        .post(`/recipients/${id}/edit`)
        .type('form')
        .send({ _csrf: token, ...body });

    expect(
      (await admin.post(`/recipients/${boss.id}/delete`).type('form').send({ _csrf: token })).status,
    ).toBe(409);
    // Last active master: no demote, no deactivate (no isActive = unchecked).
    expect(
      (await edit(boss.id, { name: 'Boss', email: 'boss@test.local', type: 'NORMAL', isActive: 'on' }))
        .status,
    ).toBe(409);
    expect((await edit(boss.id, { name: 'Boss', email: 'boss@test.local', type: 'MASTER' })).status).toBe(
      409,
    );
    expect((await own.services.recipients.getById(boss.id)).isActive).toBe(true);

    // With a second active master, the first can be deactivated and demoted, then promoted again.
    const second = await own.services.recipients.create({
      name: 'Second',
      email: 'second@test.local',
      type: 'NORMAL',
      isActive: true,
    });
    expect(
      (await edit(second.id, { name: 'Second', email: 'second@test.local', type: 'MASTER', isActive: 'on' }))
        .status,
    ).toBe(303);
    expect((await edit(boss.id, { name: 'Boss', email: 'boss@test.local', type: 'MASTER' })).status).toBe(
      303,
    );
    expect((await own.services.recipients.getById(boss.id)).isActive).toBe(false);
    expect(
      (await edit(boss.id, { name: 'Boss', email: 'boss@test.local', type: 'NORMAL', isActive: 'on' }))
        .status,
    ).toBe(303);
    expect((await own.services.recipients.getById(boss.id)).type).toBe('NORMAL');
    await own.stop();
  });

  it('escapes recipient names in the list', async () => {
    const admin = await t.loginAs(ADMIN);
    await t.services.recipients.create({
      name: '<script>alert(1)</script>',
      email: 'xss@test.local',
      type: 'NORMAL',
      isActive: true,
    });
    const list = await admin.get('/recipients');
    expect(list.text).not.toContain('<script>alert(1)</script>');
    expect(list.text).toContain('&lt;script&gt;');
  });
});
