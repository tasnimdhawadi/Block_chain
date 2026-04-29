// truffle-config.js  —  Configuration pour Ganache UI (port 7545) ou Ganache CLI (8545)
module.exports = {
  networks: {
    development: {
      host: "127.0.0.1",
      port: 7545,          // ← Ganache UI  (changer en 8545 pour ganache-cli)
      network_id: "*",
      gas: 6721975,
      gasPrice: 20000000000,
    },
  },
  compilers: {
    solc: {
      version: "0.8.21",
      settings: {
        optimizer: { enabled: true, runs: 200 },
        evmVersion: "london",
      },
    },
  },
  mocha: { timeout: 100000 },
};
