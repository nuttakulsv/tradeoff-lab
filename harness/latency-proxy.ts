import { createServer as http } from 'node:http';
import { connect, createServer, type Socket } from 'node:net';
import { PROXY_HEALTH_PORT, PROXY_OFFSET } from './infra.js';

// usage: latency-proxy <ms each way> <port>...
// Listens on port + PROXY_OFFSET and forwards to port, holding every chunk for <ms>.
const [delay, ...ports] = process.argv.slice(2).map(Number);

function pipe(from: Socket, to: Socket) {
  // Timers with the same delay fire in the order they were set, so bytes stay in order.
  from.on('data', (chunk) => setTimeout(() => to.writable && to.write(chunk), delay));
  from.on('end', () => setTimeout(() => to.end(), delay));
  from.on('error', () => to.destroy());
  from.on('close', () => setTimeout(() => to.destroy(), delay * 2));
}

for (const port of ports) {
  createServer({ allowHalfOpen: true, noDelay: true }, (client) => {
    const upstream = connect({ port, host: '127.0.0.1', allowHalfOpen: true, noDelay: true });
    pipe(client, upstream);
    pipe(upstream, client);
  }).listen(port + PROXY_OFFSET, '127.0.0.1');
}
http((_req, res) => res.end('ok')).listen(PROXY_HEALTH_PORT, '127.0.0.1');
