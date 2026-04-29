#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
//  server.js  —  API REST HTTP pour la blockchain (aucune dépendance externe)
// ─────────────────────────────────────────────────────────────────────────────

const http = require('http');
const fs   = require('fs');
const path = require('path');
const { Blockchain, Transaction } = require('./blockchain');
const { SimpleStorageABI, TokenABI, VotingABI, ContractRunner } = require('./contracts');

const PORT = 3000;

// ─── Initialisation ───────────────────────────────────────────────────────────
const bc = new Blockchain(3);
bc.initWallet('Alice',   1000);
bc.initWallet('Bob',      500);
bc.initWallet('Charlie',  200);
bc.initWallet('Miner',      0);

// Données de démonstration
bc.addTransaction(new Transaction('Alice',   'Bob',     100, 'Demo tx 1'));
bc.addTransaction(new Transaction('Bob',     'Charlie',  50, 'Demo tx 2'));
bc.minePendingTransactions('Miner');

bc.addTransaction(new Transaction('Charlie', 'Alice',   30, 'Demo tx 3'));
bc.minePendingTransactions('Miner');

const runner = new ContractRunner();
runner.deploy(SimpleStorageABI);
runner.deploy(TokenABI);
runner.deploy(VotingABI);

// ─── Helpers HTTP ──────────────────────────────────────────────────────────────
function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end',  () => {
      try { resolve(body ? JSON.parse(body) : {}); }
      catch { reject(new Error('Invalid JSON')); }
    });
  });
}

function send(res, statusCode, data) {
  const json = JSON.stringify(data, null, 2);
  res.writeHead(statusCode, {
    'Content-Type':  'application/json',
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(json);
}

function sendHtml(res, html) {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
}

// ─── Routes ───────────────────────────────────────────────────────────────────
const routes = {
  // ── Blockchain ──────────────────────────────────────────────────────────────
  'GET /':              (req, res) => send(res, 200, { message: '🔗 Blockchain API', version: '1.0', docs: '/help' }),

  'GET /chain':         (req, res) => send(res, 200, { chain: bc.chain.map(b => b.toJSON()), length: bc.chain.length }),

  'GET /blocks':        (req, res) => send(res, 200, { blocks: bc.chain.map(b => b.toJSON()) }),

  'GET /block/:id':     (req, res, params) => {
    const idx = parseInt(params.id);
    const block = bc.chain[idx];
    if (!block) return send(res, 404, { error: `Block #${idx} not found` });
    return send(res, 200, { block: block.toJSON() });
  },

  'GET /pending':       (req, res) => send(res, 200, {
    pending: bc.pendingTxs.map(t => t.toJSON ? t.toJSON() : t),
    count: bc.pendingTxs.length,
  }),

  'POST /transaction':  async (req, res) => {
    try {
      const body = await parseBody(req);
      const { sender, receiver, amount, data } = body;
      if (!sender || !receiver || !amount) throw new Error('sender, receiver and amount required');

      const tx = new Transaction(sender, receiver, Number(amount), data || '');
      bc.initWallet(sender,   bc.getBalance(sender));
      bc.initWallet(receiver, bc.getBalance(receiver));
      bc.addTransaction(tx);
      return send(res, 201, { success: true, transaction: tx.toJSON() });
    } catch (e) {
      return send(res, 400, { error: e.message });
    }
  },

  'POST /mine':         async (req, res) => {
    try {
      const body = await parseBody(req);
      const miner = body.miner || 'Miner';
      bc.initWallet(miner, bc.getBalance(miner));
      if (bc.pendingTxs.length === 0) {
        const dummy = new Transaction('NETWORK', miner, 0, 'empty-mine');
        bc.pendingTxs.push(dummy);
      }
      const { block, miningResult } = bc.minePendingTransactions(miner);
      return send(res, 200, {
        success: true,
        block: block.toJSON(),
        mining: miningResult,
      });
    } catch (e) {
      return send(res, 400, { error: e.message });
    }
  },

  'GET /validate':      (req, res) => send(res, 200, { validation: bc.isChainValid() }),

  'GET /summary':       (req, res) => send(res, 200, { summary: bc.summary() }),

  'GET /balance/:address': (req, res, params) => {
    const addr = params.address;
    bc.initWallet(addr, 0);
    return send(res, 200, { address: addr, balance: bc.getBalance(addr) });
  },

  // ── Smart Contracts ──────────────────────────────────────────────────────────
  'GET /contracts':     (req, res) => send(res, 200, {
    contracts: Object.keys(runner.registry).map(name => ({
      name,
      state:   runner.getState(name),
      calls:   runner.getHistory(name).length,
    })),
  }),

  'POST /contract/call': async (req, res) => {
    try {
      const { contract, method, args, caller } = await parseBody(req);
      if (!contract || !method) throw new Error('contract and method required');
      const result = runner.call(contract, method, args || {}, caller || 'anon');
      return send(res, 200, { success: true, contract, method, result });
    } catch (e) {
      return send(res, 400, { error: e.message });
    }
  },

  'GET /contract/:name': (req, res, params) => {
    const state = runner.getState(params.name);
    if (!state) return send(res, 404, { error: `Contract "${params.name}" not found` });
    return send(res, 200, {
      name: params.name,
      state,
      history: runner.getHistory(params.name),
    });
  },

  'GET /help':          (req, res) => send(res, 200, {
    endpoints: [
      'GET  /chain                → toute la chaîne',
      'GET  /block/:id            → un bloc par index',
      'GET  /pending              → transactions en attente',
      'POST /transaction          → créer une transaction  { sender, receiver, amount, data }',
      'POST /mine                 → miner un bloc          { miner }',
      'GET  /validate             → valider la chaîne',
      'GET  /summary              → résumé',
      'GET  /balance/:address     → solde d\'un wallet',
      'GET  /contracts            → liste des contrats',
      'POST /contract/call        → appeler un contrat     { contract, method, args, caller }',
      'GET  /contract/:name       → état d\'un contrat',
      'GET  /dashboard            → interface web',
    ],
  }),

  // ── Dashboard HTML ────────────────────────────────────────────────────────────
  'GET /dashboard': (req, res) => {
    const htmlFile = path.join(__dirname, 'dashboard.html');
    if (fs.existsSync(htmlFile)) {
      sendHtml(res, fs.readFileSync(htmlFile, 'utf8'));
    } else {
      send(res, 404, { error: 'dashboard.html not found. Run: node server.js' });
    }
  },
};

// ─── Router ───────────────────────────────────────────────────────────────────
function matchRoute(method, url) {
  const cleanUrl = url.split('?')[0];
  for (const [key, handler] of Object.entries(routes)) {
    const [routeMethod, routePath] = key.split(' ');
    if (routeMethod !== method) continue;

    // Build regex from route path
    const paramNames = [];
    const regexStr   = routePath.replace(/:([^/]+)/g, (_, name) => {
      paramNames.push(name);
      return '([^/]+)';
    });
    const match = cleanUrl.match(new RegExp(`^${regexStr}$`));
    if (match) {
      const params = {};
      paramNames.forEach((name, i) => { params[name] = match[i + 1]; });
      return { handler, params };
    }
  }
  return null;
}

// ─── Server ───────────────────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  // CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin':  '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    return res.end();
  }

  const route = matchRoute(req.method, req.url);
  if (!route) {
    return send(res, 404, { error: `Route "${req.method} ${req.url}" not found`, hint: 'GET /help' });
  }

  try {
    await route.handler(req, res, route.params);
  } catch (e) {
    send(res, 500, { error: 'Internal server error', message: e.message });
  }
});

server.listen(PORT, () => {
  console.log(`
╔══════════════════════════════════════════════════════════╗
║  🔗  Blockchain API Server  —  http://localhost:${PORT}    ║
╠══════════════════════════════════════════════════════════╣
║  GET  /chain           → toute la chaîne                 ║
║  GET  /summary         → résumé général                  ║
║  GET  /balance/Alice   → solde d'un wallet               ║
║  POST /transaction     → nouvelle transaction            ║
║  POST /mine            → miner un bloc                   ║
║  GET  /contracts       → smart contracts                 ║
║  GET  /dashboard       → interface web                   ║
║  GET  /help            → tous les endpoints              ║
╚══════════════════════════════════════════════════════════╝
  `);
});

module.exports = { server, bc, runner };
