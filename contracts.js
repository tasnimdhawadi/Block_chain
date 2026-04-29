// ─────────────────────────────────────────────────────────────────────────────
//  contracts.js  —  Exemple de smart contracts déployés sur notre blockchain
// ─────────────────────────────────────────────────────────────────────────────

/**
 * SimpleStorage.sol  →  porté en JavaScript pour la demo
 *
 * Contrat 1 : SimpleStorage
 *   - stocker / récupérer une valeur entière
 *
 * Contrat 2 : Token  (ERC-20 simplifié)
 *   - totalSupply, balances, transfer
 *
 * Contrat 3 : Voting
 *   - créer des propositions, voter, résultat
 */

// ─── SimpleStorage ────────────────────────────────────────────────────────────
const SimpleStorageABI = {
  name: 'SimpleStorage',
  initialState: {
    storedValue: 0,
    owner: null,
  },
  methods: {
    /**
     * set(key, value, caller)  →  stocke une valeur
     */
    set(state, { key, value }, caller) {
      state[key] = value;
      return { success: true, key, value };
    },

    /**
     * get(key)  →  lit une valeur
     */
    get(state, { key }) {
      return { success: true, key, value: state[key] };
    },

    /**
     * setStoredValue(value, caller)  →  alias historique
     */
    setStoredValue(state, { value }, caller) {
      state.storedValue = value;
      state.lastEditor  = caller;
      return { success: true, storedValue: value };
    },

    getStoredValue(state) {
      return { success: true, storedValue: state.storedValue };
    },
  },
};

// ─── Token (ERC-20 simplifié) ─────────────────────────────────────────────────
const TokenABI = {
  name: 'Token',
  initialState: {
    name:        'DemoToken',
    symbol:      'DTK',
    totalSupply: 1_000_000,
    balances: {
      Alice:   500_000,
      Bob:     300_000,
      Charlie: 200_000,
    },
    allowances: {},
  },
  methods: {
    balanceOf(state, { owner }) {
      return { success: true, owner, balance: state.balances[owner] ?? 0 };
    },

    transfer(state, { from, to, amount }, caller) {
      if (caller !== from) throw new Error('Token: caller must be sender');
      const bal = state.balances[from] ?? 0;
      if (bal < amount) throw new Error(`Token: insufficient balance (${bal} < ${amount})`);
      state.balances[from] -= amount;
      state.balances[to]    = (state.balances[to] ?? 0) + amount;
      return { success: true, from, to, amount, newBalance: state.balances[from] };
    },

    totalSupply(state) {
      return { success: true, totalSupply: state.totalSupply };
    },

    mint(state, { to, amount }, caller) {
      if (caller !== 'owner') throw new Error('Token: only owner can mint');
      state.balances[to]   = (state.balances[to] ?? 0) + amount;
      state.totalSupply   += amount;
      return { success: true, to, amount, newTotalSupply: state.totalSupply };
    },
  },
};

// ─── Voting ────────────────────────────────────────────────────────────────────
const VotingABI = {
  name: 'Voting',
  initialState: {
    proposals: [
      { id: 0, title: 'Augmenter la récompense de minage à 100 DTK', voteCount: 0 },
      { id: 1, title: 'Réduire la difficulté de minage à 2',          voteCount: 0 },
      { id: 2, title: 'Ajouter un mécanisme de staking',              voteCount: 0 },
    ],
    voters: {},    // address → proposalId voted
    status: 'open', // open | closed
  },
  methods: {
    vote(state, { proposalId }, caller) {
      if (state.status !== 'open')          throw new Error('Voting: election closed');
      if (state.voters[caller] !== undefined) throw new Error('Voting: already voted');
      if (!state.proposals[proposalId])    throw new Error('Voting: unknown proposal');

      state.proposals[proposalId].voteCount++;
      state.voters[caller] = proposalId;
      return { success: true, voter: caller, proposalId };
    },

    getResults(state) {
      const winner = state.proposals.reduce((a, b) => (a.voteCount >= b.voteCount ? a : b));
      return { success: true, proposals: state.proposals, winner, status: state.status };
    },

    closeVoting(state, _, caller) {
      if (caller !== 'admin') throw new Error('Voting: only admin can close');
      state.status = 'closed';
      return { success: true, status: 'closed' };
    },
  },
};

// ─── Dispatcher (simule l'ABI call) ──────────────────────────────────────────
class ContractRunner {
  constructor() {
    this.registry = {};
  }

  deploy(abi) {
    this.registry[abi.name] = {
      abi,
      state:     JSON.parse(JSON.stringify(abi.initialState)),
      txHistory: [],
    };
    console.log(`[Contract] ✓ Deployed "${abi.name}"`);
    return abi.name;
  }

  call(contractName, method, args = {}, caller = 'anon') {
    const entry = this.registry[contractName];
    if (!entry) throw new Error(`Contract "${contractName}" not deployed`);
    if (!entry.abi.methods[method]) throw new Error(`Method "${method}" not found on "${contractName}"`);

    const result = entry.abi.methods[method](entry.state, args, caller);
    entry.txHistory.push({ method, args, caller, result, timestamp: Date.now() });
    return result;
  }

  getState(contractName) {
    return this.registry[contractName]?.state;
  }

  getHistory(contractName) {
    return this.registry[contractName]?.txHistory ?? [];
  }
}

module.exports = { SimpleStorageABI, TokenABI, VotingABI, ContractRunner };
