const crypto = require('crypto');

// ─────────────────────────────────────────────
//  Transaction
// ─────────────────────────────────────────────
class Transaction {
  constructor(sender, receiver, amount, data = '') {
    this.sender    = sender;
    this.receiver  = receiver;
    this.amount    = amount;
    this.data      = data;
    this.timestamp = Date.now();
    this.id        = this._hash();
  }

  _hash() {
    return crypto
      .createHash('sha256')
      .update(this.sender + this.receiver + this.amount + this.timestamp + this.data)
      .digest('hex')
      .slice(0, 16);
  }

  toJSON() {
    return {
      id:        this.id,
      sender:    this.sender,
      receiver:  this.receiver,
      amount:    this.amount,
      data:      this.data,
      timestamp: this.timestamp,
    };
  }
}

// ─────────────────────────────────────────────
//  Block
// ─────────────────────────────────────────────
class Block {
  constructor(index, transactions, previousHash = '0000000000000000', difficulty = 4) {
    this.index        = index;
    this.timestamp    = Date.now();
    this.transactions = transactions;
    this.previousHash = previousHash;
    this.difficulty   = difficulty;
    this.nonce        = 0;
    this.hash         = this.calculateHash();
  }

  calculateHash() {
    return crypto
      .createHash('sha256')
      .update(
        this.index +
        this.timestamp +
        JSON.stringify(this.transactions) +
        this.previousHash +
        this.nonce
      )
      .digest('hex');
  }

  // Proof-of-Work mining
  mine() {
    const target = '0'.repeat(this.difficulty);
    const start  = Date.now();

    while (!this.hash.startsWith(target)) {
      this.nonce++;
      this.hash = this.calculateHash();
    }

    return {
      hash:        this.hash,
      nonce:       this.nonce,
      timeMs:      Date.now() - start,
      difficulty:  this.difficulty,
    };
  }

  toJSON() {
    return {
      index:        this.index,
      timestamp:    this.timestamp,
      transactions: this.transactions.map(t => t.toJSON ? t.toJSON() : t),
      previousHash: this.previousHash,
      hash:         this.hash,
      nonce:        this.nonce,
      difficulty:   this.difficulty,
    };
  }
}

// ─────────────────────────────────────────────
//  Blockchain
// ─────────────────────────────────────────────
class Blockchain {
  constructor(difficulty = 3) {
    this.difficulty        = difficulty;
    this.pendingTxs        = [];
    this.chain             = [this._createGenesis()];
    this.balances          = {};
    this.miningReward      = 50;
    this.smartContracts    = {};
  }

  // ── Genesis block ─────────────────────────
  _createGenesis() {
    const genesis = new Block(0, [], '0000000000000000', 1);
    genesis.hash  = genesis.calculateHash();
    return genesis;
  }

  latestBlock() {
    return this.chain[this.chain.length - 1];
  }

  // ── Wallet / Balances ─────────────────────
  initWallet(address, initialBalance = 0) {
    if (this.balances[address] === undefined) {
      this.balances[address] = initialBalance;
    }
  }

  getBalance(address) {
    return this.balances[address] ?? 0;
  }

  // ── Transactions ──────────────────────────
  addTransaction(tx) {
    if (!tx.sender || !tx.receiver) throw new Error('Transaction must have sender & receiver');
    if (tx.amount <= 0)             throw new Error('Amount must be positive');

    const senderBal = this.getBalance(tx.sender);
    if (tx.sender !== 'NETWORK' && senderBal < tx.amount) {
      throw new Error(
        `Insufficient funds: ${tx.sender} has ${senderBal} but tries to send ${tx.amount}`
      );
    }

    this.pendingTxs.push(tx);
    return tx;
  }

  // ── Mining ────────────────────────────────
  minePendingTransactions(minerAddress) {
    // Mining reward
    const reward = new Transaction('NETWORK', minerAddress, this.miningReward, 'Mining reward');
    this.pendingTxs.push(reward);

    const block = new Block(
      this.chain.length,
      [...this.pendingTxs],
      this.latestBlock().hash,
      this.difficulty
    );

    const miningResult = block.mine();
    this.chain.push(block);

    // Update balances
    for (const tx of block.transactions) {
      if (tx.sender !== 'NETWORK') {
        this.balances[tx.sender] = (this.balances[tx.sender] ?? 0) - tx.amount;
      }
      this.balances[tx.receiver] = (this.balances[tx.receiver] ?? 0) + tx.amount;
    }

    this.pendingTxs = [];
    return { block, miningResult };
  }

  // ── Validation ────────────────────────────
  isChainValid() {
    for (let i = 1; i < this.chain.length; i++) {
      const current  = this.chain[i];
      const previous = this.chain[i - 1];

      const recalculated = new Block(
        current.index,
        current.transactions,
        current.previousHash,
        current.difficulty
      );
      recalculated.nonce = current.nonce;

      if (current.hash !== recalculated.calculateHash()) {
        return { valid: false, reason: `Block #${i} hash mismatch`, blockIndex: i };
      }
      if (current.previousHash !== previous.hash) {
        return { valid: false, reason: `Block #${i} broken chain link`, blockIndex: i };
      }
    }
    return { valid: true, reason: 'Chain is valid', blockIndex: null };
  }

  // ── Smart Contract (basic key/value store) ─
  deployContract(name, initialState) {
    this.smartContracts[name] = {
      name,
      state:     { ...initialState },
      createdAt: Date.now(),
      calls:     [],
    };
    return this.smartContracts[name];
  }

  callContract(name, method, args, caller) {
    const contract = this.smartContracts[name];
    if (!contract) throw new Error(`Contract "${name}" not found`);

    let result;

    // Minimal built-in ABI
    if (method === 'get') {
      result = contract.state[args.key];
    } else if (method === 'set') {
      contract.state[args.key] = args.value;
      result = true;
    } else if (method === 'transfer' && name === 'Token') {
      const { from, to, amount } = args;
      if ((contract.state.balances[from] ?? 0) < amount) throw new Error('Token: insufficient balance');
      contract.state.balances[from] -= amount;
      contract.state.balances[to]    = (contract.state.balances[to] ?? 0) + amount;
      result = true;
    } else {
      throw new Error(`Unknown method "${method}" on contract "${name}"`);
    }

    contract.calls.push({ method, args, caller, result, timestamp: Date.now() });
    return result;
  }

  // ── Summary ───────────────────────────────
  summary() {
    return {
      totalBlocks:    this.chain.length,
      totalTxs:       this.chain.reduce((s, b) => s + b.transactions.length, 0),
      pendingTxs:     this.pendingTxs.length,
      difficulty:     this.difficulty,
      isValid:        this.isChainValid().valid,
      balances:       { ...this.balances },
      contracts:      Object.keys(this.smartContracts),
      miningReward:   this.miningReward,
    };
  }
}

module.exports = { Blockchain, Block, Transaction };
