import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { once } from 'node:events';
import { afterEach, describe, expect, it } from 'vitest';
import { PaymentClient } from '../src/shared/payment-client.js';

let server: Server;
afterEach(() => server.close());

/** A provider that hangs up on every charge and answers lookups with `status`. */
async function provider(status: number, body: unknown = {}) {
  server = createServer((req, res) => {
    if (req.method === 'POST') return void res.destroy();
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
  }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  return new PaymentClient(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
}

describe('the last attempt when a charge gets no answer', () => {
  it('finds money that was taken', async () => {
    const client = await provider(200, { id: 'ch_1', status: 'captured' });
    expect(await client.chargeOrFind('o', 1)).toEqual({ ok: true, chargeId: 'ch_1' });
  });

  it('gives up only when the provider says there is no charge', async () => {
    const client = await provider(404);
    expect(await client.chargeOrFind('o', 1)).toEqual({ ok: false, kind: 'unavailable' });
  });

  it('says unknown when the provider cannot be asked', async () => {
    const client = await provider(503);
    expect(await client.chargeOrFind('o', 1)).toEqual({ ok: false, kind: 'unknown' });
  });
});
