'use strict';

const http = require('node:http');
const { EventEmitter } = require('node:events');

const MAX_BODY = 64 * 1024; // hook payloads are small; anything bigger is not for us

function readJsonBody(req, res, onParsed) {
  let body = '';
  let size = 0;
  req.on('data', (chunk) => {
    size += chunk.length;
    if (size > MAX_BODY) return req.destroy();
    body += chunk;
  });
  req.on('end', () => {
    res.statusCode = 204;
    res.end();
    let evt;
    try {
      evt = JSON.parse(body);
    } catch {
      return;
    }
    onParsed(evt);
  });
  req.on('error', () => {});
}

// Localhost endpoint for Claude Code hooks (+ a tiny control channel so the
// `claude-puppy disable` CLI script can tell an already-running instance to
// quit). Emits 'hook' / 'control' with the parsed payload, 'error' on server
// errors. Never throws on bad input — a broken POST must never take the
// puppy down.
function startServer(port) {
  const emitter = new EventEmitter();
  const server = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url === '/health') {
      res.statusCode = 200;
      return res.end('ok');
    }
    if (req.method === 'POST' && req.url === '/control') {
      return readJsonBody(req, res, (evt) => {
        if (evt && typeof evt.action === 'string') emitter.emit('control', evt);
      });
    }
    if (req.method !== 'POST' || req.url !== '/hook') {
      res.statusCode = 404;
      return res.end();
    }
    readJsonBody(req, res, (evt) => {
      if (evt && typeof evt.hook_event_name === 'string') emitter.emit('hook', evt);
    });
  });
  server.on('error', (err) => emitter.emit('error', err));
  server.listen(port, '127.0.0.1');
  return emitter;
}

module.exports = { startServer };
