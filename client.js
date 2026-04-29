#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────────────────────
//  client.js  —  Client blockchain complet avec demo interactive
// ─────────────────────────────────────────────────────────────────────────────

const { Blockchain, Transaction } = require('./blockchain');
const { SimpleStorageABI, TokenABI, VotingABI, ContractRunner } = require('./contracts');

// ─── Helpers ──────────────────────────────────────────────────────────────────
const LINE  = '─'.repeat(60);
const DLINE = '═'.repeat(60);

function header(title) {
  console.log('\n' + DLINE);
  console.log(`  ${title}`);
  console.log(DLINE);
}

function section(title) {
  console.log('\n' + LINE);
  console.log(`  ▶ ${title}`);
  console.log(LINE);
}

function ok(msg)   { console.log(`  ✓  ${msg}`); }
function info(msg) { console.log(`  ℹ  ${msg}`); }
function warn(msg) { console.log(`  ⚠  ${msg}`); }
function err(msg)  { console.log(`  ✗  ${msg}`); }

function printBlock(block) {
  const b = block.toJSON ? block.toJSON() : block;
  console.log(`
  ┌─ Block #${b.index} ${'─'.repeat(40 - String(b.index).length)}
  │  Hash         : ${b.hash.slice(0, 32)}...
  │  Prev Hash    : ${b.previousHash.slice(0, 32)}...
  │  Nonce        : ${b.nonce}
  │  Difficulty   : ${'*'.repeat(b.difficulty)} (${b.difficulty})
  │  Transactions : ${b.transactions.length}
  │  Time         : ${new Date(b.timestamp).toISOString()}
  └${'─'.repeat(46)}`);

  b.transactions.forEach((tx, i) => {
    const t = tx.toJSON ? tx.toJSON() : tx;
    console.log(`     [${i}] ${t.sender.padEnd(10)} → ${t.receiver.padEnd(10)}  ${String(t.amount).padStart(8)} ETH  ${t.data || ''}`);
  });
}

function printBalances(bc, wallets) {
  console.log('\n  Portefeuilles :');
  wallets.forEach(w => {
    const bal = bc.getBalance(w);
    const bar = '█'.repeat(Math.min(30, Math.floor(bal / 10)));
    console.log(`    ${w.padEnd(12)} ${String(bal).padStart(6)} ETH  ${bar}`);
  });
}

// ─────────────────────────────────────────────────────────────────────────────
//  DEMO PRINCIPALE
// ─────────────────────────────────────────────────────────────────────────────
async function runDemo() {
  header('🔗  BLOCKCHAIN DEMO  —  Application complète Node.js');

  // ── 1. Initialiser la blockchain ────────────────────────────────────────────
  section('1. Initialisation de la blockchain (difficulté = 3)');
  const bc = new Blockchain(3);
  const wallets = ['Alice', 'Bob', 'Charlie', 'Miner'];

  bc.initWallet('Alice',   1000);
  bc.initWallet('Bob',      500);
  bc.initWallet('Charlie',  200);
  bc.initWallet('Miner',      0);

  ok('Blockchain créée avec un bloc Genesis');
  printBalances(bc, wallets);

  // ── 2. Bloc #1  —  transactions simples ─────────────────────────────────────
  section('2. Bloc #1  —  Transactions simples');

  const tx1 = new Transaction('Alice', 'Bob',     100, 'Paiement loyer');
  const tx2 = new Transaction('Bob',   'Charlie',  50, 'Remboursement');
  const tx3 = new Transaction('Alice', 'Charlie',  75, 'Cadeau anniversaire');

  bc.addTransaction(tx1);
  bc.addTransaction(tx2);
  bc.addTransaction(tx3);

  ok(`3 transactions en attente (mempool)`);
  info(`Mining en cours avec difficulté = ${bc.difficulty}...`);

  const { block: b1, miningResult: m1 } = bc.minePendingTransactions('Miner');
  ok(`Bloc #1 miné !  nonce=${m1.nonce}  temps=${m1.timeMs}ms  hash=${b1.hash.slice(0,20)}...`);
  printBlock(b1);
  printBalances(bc, wallets);

  // ── 3. Bloc #2  —  plus de transactions ─────────────────────────────────────
  section('3. Bloc #2  —  Plus de transactions');

  const tx4 = new Transaction('Charlie', 'Alice',  30, 'Vente produit');
  const tx5 = new Transaction('Bob',     'Alice',  20, 'Service rendu');
  const tx6 = new Transaction('Alice',   'Bob',   200, 'Investissement DeFi');

  bc.addTransaction(tx4);
  bc.addTransaction(tx5);
  bc.addTransaction(tx6);

  info('Mining bloc #2...');
  const { block: b2, miningResult: m2 } = bc.minePendingTransactions('Miner');
  ok(`Bloc #2 miné !  nonce=${m2.nonce}  temps=${m2.timeMs}ms`);
  printBlock(b2);
  printBalances(bc, wallets);

  // ── 4. Validation de la chaîne ───────────────────────────────────────────────
  section('4. Validation de la chaîne');
  const validation = bc.isChainValid();
  if (validation.valid) {
    ok('✅  Chaîne valide — tous les hashes et liens sont corrects');
  } else {
    err(`Chaîne invalide : ${validation.reason} (bloc #${validation.blockIndex})`);
  }

  // ── 5. Tentative de falsification ────────────────────────────────────────────
  section('5. Tentative de falsification (attaque 51%)');
  info('Modification du montant de tx1 dans le bloc #1...');
  bc.chain[1].transactions[0].amount = 9999;   // falsification

  const validation2 = bc.isChainValid();
  if (!validation2.valid) {
    ok(`Falsification DÉTECTÉE  →  ${validation2.reason}`);
  } else {
    warn('Falsification non détectée ! (ne devrait pas arriver)');
  }

  // Restaurer
  bc.chain[1].transactions[0].amount = 100;

  // ── 6. Transaction invalide (fonds insuffisants) ─────────────────────────────
  section('6. Transaction invalide — fonds insuffisants');
  try {
    const badTx = new Transaction('Bob', 'Alice', 999999, 'Tentative de vol');
    bc.addTransaction(badTx);
    err('Transaction acceptée (ne devrait pas arriver)');
  } catch (e) {
    ok(`Transaction rejetée : ${e.message}`);
  }

  // ── 7. Smart contracts ───────────────────────────────────────────────────────
  section('7. Smart Contracts');

  const runner = new ContractRunner();

  // — SimpleStorage —
  console.log('\n  [SimpleStorage]');
  runner.deploy(SimpleStorageABI);
  runner.call('SimpleStorage', 'setStoredValue', { value: 42 }, 'Alice');
  const sv = runner.call('SimpleStorage', 'getStoredValue', {}, 'Bob');
  ok(`setStoredValue(42)  →  getStoredValue() = ${sv.storedValue}`);

  runner.call('SimpleStorage', 'set', { key: 'temperature', value: '22°C' }, 'Charlie');
  const temp = runner.call('SimpleStorage', 'get', { key: 'temperature' }, 'Alice');
  ok(`set("temperature","22°C")  →  get("temperature") = ${temp.value}`);

  // — Token ERC-20 —
  console.log('\n  [Token ERC-20  —  DemoToken / DTK]');
  runner.deploy(TokenABI);

  const aliceBal0 = runner.call('Token', 'balanceOf', { owner: 'Alice' }, 'Alice');
  ok(`Alice balance initiale : ${aliceBal0.balance.toLocaleString()} DTK`);

  const transferResult = runner.call('Token', 'transfer', { from: 'Alice', to: 'Bob', amount: 50000 }, 'Alice');
  ok(`Alice → Bob  50 000 DTK  |  nouveau solde Alice : ${transferResult.newBalance.toLocaleString()} DTK`);

  const supply = runner.call('Token', 'totalSupply', {}, 'Alice');
  ok(`Total supply : ${supply.totalSupply.toLocaleString()} DTK`);

  // — Voting —
  console.log('\n  [Voting — Gouvernance DAO]');
  runner.deploy(VotingABI);

  runner.call('Voting', 'vote', { proposalId: 0 }, 'Alice');
  runner.call('Voting', 'vote', { proposalId: 1 }, 'Bob');
  runner.call('Voting', 'vote', { proposalId: 0 }, 'Charlie');
  runner.call('Voting', 'vote', { proposalId: 2 }, 'Miner');
  ok('4 votes enregistrés (Alice, Bob, Charlie, Miner)');

  try {
    runner.call('Voting', 'vote', { proposalId: 1 }, 'Alice');
  } catch (e) {
    ok(`Double vote bloqué : ${e.message}`);
  }

  const results = runner.call('Voting', 'getResults', {}, 'anyone');
  console.log('\n  Résultats :');
  results.proposals.forEach(p => {
    const bar = '▓'.repeat(p.voteCount * 5);
    console.log(`    [${p.id}] ${p.title.padEnd(50)} ${p.voteCount} vote(s)  ${bar}`);
  });
  ok(`Proposition gagnante : "${results.winner.title}"`);

  // ── 8. Résumé final ──────────────────────────────────────────────────────────
  section('8. Résumé de la blockchain');
  const summary = bc.summary();
  console.log(`
  Blocs totaux    : ${summary.totalBlocks}
  Transactions    : ${summary.totalTxs}
  En attente      : ${summary.pendingTxs}
  Difficulté      : ${summary.difficulty}
  Chaîne valide   : ${summary.isValid ? '✅  OUI' : '❌  NON'}
  Récompense minage : ${summary.miningReward} ETH
  Contrats déployés : ${Object.keys(runner.registry).join(', ')}
  `);

  printBalances(bc, wallets);

  header('✅  Demo terminée avec succès !');
  console.log(`
  Fichiers du projet :
    blockchain.js   —  Core : Block, Transaction, Blockchain
    contracts.js    —  Smart contracts : SimpleStorage, Token, Voting
    client.js       —  Client demo (ce fichier)
    server.js       —  API REST HTTP (port 3000)
    dashboard.html  —  Interface web interactive

  Commandes :
    node client.js          →  cette demo
    node server.js          →  API REST + dashboard web
  `);
}

runDemo().catch(console.error);
