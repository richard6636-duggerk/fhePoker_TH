# FHE-based On-Chain Texas Hold'em Poker

Dive into the world of poker like never before with our **FHE-based On-Chain Texas Hold'em Poker** game! Built upon the groundbreaking capabilities of **Zama's Fully Homomorphic Encryption technology**, this platform ensures that your private cards remain confidential. Only you, the player, can see your hidden cards, significantly enhancing the game experience while mitigating risks of cheating and collusion.

## The Problem at Hand

Traditional online poker platforms face significant challenges in maintaining player privacy and preventing cheating. Players' private cards are usually visible to the server or other players, raising substantial concerns over trust and integrity. This lack of transparency can discourage participation and threaten the game's fairness.

## Harnessing FHE to Secure Your Game

Our solution leverages the **Fully Homomorphic Encryption (FHE)** technology from Zama to ensure that players’ private information is not exposed to anyone, not even the server. With FHE, we can perform computations on encrypted data without needing to decrypt it first. This means that while all actions in the game are processed securely, players can be confident their private cards remain hidden from view.

This implementation harnesses **Concrete**, Zama's open-source libraries that provide an exceptional foundation for confidential computing, making our platform not only secure but also resilient against cheating.

## Core Features 🌟

- **Private Card Protection**: Player's hole cards are encrypted with FHE, ensuring that no one else can see them.
- **Open Public Cards**: Community cards are displayed openly, allowing strategic gameplay without compromising player confidentiality.
- **Encrypted Betting Logic**: Betting actions are processed through an encrypted connection, maintaining privacy while ensuring fairness.
- **Homomorphic Comparison**: The winning hand is determined through homomorphic comparisons, providing an accurate outcome without revealing private cards.

## Technology Stack 🛠️

- **Zama FHE SDK**: The core technology powering our secure poker game.
- **Node.js**: For server-side JavaScript runtime environment.
- **Hardhat**: For Ethereum development environment.
- **Solidity**: Smart contract programming language for deploying the poker game on-chain.
- **Express.js**: To handle server requests.

## Directory Structure 📂

Here’s a quick overview of the project's directory structure:

```
fhePoker_TH/
│
├── contracts/
│   └── fhePoker_TH.sol
├── src/
│   ├── index.js
│   ├── pokerLogic.js
│   └── utils.js
├── tests/
│   ├── poker.test.js
│   └── utils.test.js
├── package.json
└── README.md
```

## Getting Started 🚀

To get up and running with the FHE-based On-Chain Texas Hold'em Poker, follow these setup instructions carefully. **Do not use `git clone` or any URLs.**

### Prerequisites

Make sure you have the following software installed:

- Node.js (version 14.x or later)
- Hardhat or Foundry for Ethereum development

### Installation Instructions

1. First, download the project files to your local machine.
2. Navigate to the project folder in your terminal.
3. Run the following command to install all necessary dependencies, including the Zama FHE libraries:

   ```bash
   npm install
   ```

## Build & Run Your Game 🎮

Once you've installed the dependencies, you can compile and run the poker game with these commands:

1. **Compile the Smart Contracts:**

   ```bash
   npx hardhat compile
   ```

2. **Run the Tests:**

   To ensure everything is working as expected, run the tests using:

   ```bash
   npx hardhat test
   ```

3. **Start the Game:**

   Launch the server to start playing:

   ```bash
   node src/index.js
   ```

### Example Usage

Here's a quick example illustrating how a poker round may start: 

```javascript
const { PokerGame } = require('./pokerLogic');

// Initiate a new game
const game = new PokerGame();

// Player 1 and Player 2 join the game
game.addPlayer("Player1");
game.addPlayer("Player2");

// Start dealing private cards using FHE
game.dealPrivateCards();

// Public cards are dealt
game.dealPublicCards();

// Players can start placing their bets
game.placeBet("Player1", 50);
game.placeBet("Player2", 100);
```

This snippet showcases how players can join a game and initiate bets while maintaining the security of their hidden cards.

## Acknowledgements 🙏

This project is made possible thanks to the innovative work of the Zama team. Their pioneering efforts in creating open-source tools for confidential blockchain applications are instrumental in bringing secure gaming experiences to life. 

---

With **FHE-based On-Chain Texas Hold'em Poker**, you can enjoy a new level of trust and privacy in online gaming. Join us in reshaping the future of poker with cutting-edge technology! 🎉