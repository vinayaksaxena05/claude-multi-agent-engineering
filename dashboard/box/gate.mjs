// The only way out of the box: passes encrypted connections to a few fixed addresses and refuses everything else.
import http from 'node:http';
import net from 'node:net';
import { pathToFileURL } from 'node:url';

export const ALLOWED = ['api.anthropic.com:443', 'platform.claude.com:443'];

export function createGate({ allowed = ALLOWED, connect = net.connect, log = console.log } = {}) {
  const gate = http.createServer((req, res) => {
    log(`refused ${req.method}`);
    res.writeHead(403).end();
  });
  gate.on('connect', (req, client, head) => {
    client.on('error', () => client.destroy());
    if (!allowed.includes(req.url)) {
      log(`refused ${JSON.stringify(req.url).slice(0, 200)}`);
      return client.end('HTTP/1.1 403 Forbidden\r\n\r\n');
    }
    const [host, port] = req.url.split(':');
    const server = connect({ host, port: Number(port) }, () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      server.write(head);
      server.pipe(client).pipe(server);
    });
    server.on('error', () => client.destroy());
    client.on('close', () => server.destroy());
  });
  return gate;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) createGate().listen(8080, () => console.log('gate open'));
