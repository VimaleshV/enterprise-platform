// Integration tests: run against a real MySQL (migrated + seeded).
import { describe, it, expect, afterAll } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { db } from '../src/core/db.js';

const app = createApp();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function tokenFor(email: string) {
  const res = await request(app).post('/api/auth/login').send({ email, password: 'Password@123' });
  expect(res.status).toBe(200);
  return `Bearer ${res.body.accessToken}`;
}

afterAll(() => db.destroy());

describe('auth & RBAC', () => {
  it('rejects bad credentials', async () => {
    const res = await request(app).post('/api/auth/login').send({ email: 'sales@demo.com', password: 'wrong' });
    expect(res.status).toBe(401);
  });

  it('rejects requests without a token', async () => {
    expect((await request(app).get('/api/crm/customers')).status).toBe(401);
  });

  it('HR cannot read CRM; sales can', async () => {
    const hr = await tokenFor('hr@demo.com');
    const sales = await tokenFor('sales@demo.com');
    expect((await request(app).get('/api/crm/customers').set('Authorization', hr)).status).toBe(403);
    expect((await request(app).get('/api/crm/customers').set('Authorization', sales)).status).toBe(200);
  });

  it('finance can read CRM but not write it', async () => {
    const fin = await tokenFor('finance@demo.com');
    expect((await request(app).get('/api/crm/customers').set('Authorization', fin)).status).toBe(200);
    expect((await request(app).post('/api/crm/customers').set('Authorization', fin).send({ name: 'X' })).status).toBe(403);
  });

  it('validates input', async () => {
    const sales = await tokenFor('sales@demo.com');
    const res = await request(app).post('/api/crm/customers').set('Authorization', sales).send({ email: 'not-an-email' });
    expect(res.status).toBe(400);
  });
});

describe('cross-module workflows', () => {
  it('won deal in CRM creates a draft invoice in Finance', async () => {
    const sales = await tokenFor('sales@demo.com');
    const cust = await request(app).post('/api/crm/customers').set('Authorization', sales).send({ name: 'Acme Ltd', email: 'ops@acme.com' });
    const deal = await request(app).post('/api/crm/deals').set('Authorization', sales).send({ customer_id: cust.body.id, title: 'ERP licence', amount: 50000 });
    const won = await request(app).post(`/api/crm/deals/${deal.body.id}/stage`).set('Authorization', sales).send({ stage: 'won' });
    expect(won.body.stage).toBe('won');

    // closed deals can't move again
    const again = await request(app).post(`/api/crm/deals/${deal.body.id}/stage`).set('Authorization', sales).send({ stage: 'lost' });
    expect(again.status).toBe(400);

    await wait(200);
    const inv = await db('fin_invoices').where({ deal_id: deal.body.id }).first();
    expect(inv).toBeTruthy();
    expect(inv.status).toBe('draft');
    expect(Number(inv.amount)).toBe(50000);
  });

  it('hired candidate becomes an ERP employee; invalid transitions are blocked', async () => {
    const hr = await tokenFor('hr@demo.com');
    const job = await request(app).post('/api/recruitment/jobs').set('Authorization', hr).send({ title: 'Backend Dev', department: 'Engineering' });
    const email = `dev${Date.now()}@mail.com`;
    const cand = await request(app).post('/api/recruitment/candidates').set('Authorization', hr).send({ job_id: job.body.id, name: 'Priya', email });

    const skip = await request(app).post(`/api/recruitment/candidates/${cand.body.id}/stage`).set('Authorization', hr).send({ stage: 'hired' });
    expect(skip.status).toBe(400); // applied -> hired is not allowed

    for (const stage of ['interview', 'offer', 'hired']) {
      const r = await request(app).post(`/api/recruitment/candidates/${cand.body.id}/stage`).set('Authorization', hr).send({ stage });
      expect(r.status).toBe(200);
    }
    await wait(200);
    const emp = await db('erp_employees').where({ candidate_id: cand.body.id }).first();
    expect(emp?.department).toBe('Engineering');
  });

  it('stock cannot go negative', async () => {
    const ops = await tokenFor('ops@demo.com');
    const p = await request(app).post('/api/erp/products').set('Authorization', ops).send({ sku: `SKU-${Date.now()}`, name: 'Laptop', stock: 5, unit_price: 900 });
    expect((await request(app).post(`/api/erp/products/${p.body.id}/stock`).set('Authorization', ops).send({ change: -10, reason: 'sale' })).status).toBe(400);
    const ok = await request(app).post(`/api/erp/products/${p.body.id}/stock`).set('Authorization', ops).send({ change: -2, reason: 'sale' });
    expect(ok.body.stock).toBe(3);
  });
});
