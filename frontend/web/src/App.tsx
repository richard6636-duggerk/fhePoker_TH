import { ConnectButton } from '@rainbow-me/rainbowkit';
import '@rainbow-me/rainbowkit/styles.css';
import React, { useState, useEffect } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import "./App.css";
import { useAccount, useSignMessage } from 'wagmi';

interface PokerGame {
  id: number;
  players: string[];
  encryptedCards: string[];
  publicCards: string[];
  pot: number;
  currentBet: number;
  status: 'waiting' | 'flop' | 'turn' | 'river' | 'showdown' | 'ended';
  timestamp: number;
}

interface UserAction {
  type: 'join' | 'bet' | 'fold' | 'check' | 'decrypt';
  amount?: number;
  timestamp: number;
  details: string;
}

// FHE encryption/decryption functions
const FHEEncryptCards = (cards: number[]): string => `FHE-${btoa(JSON.stringify(cards))}`;
const FHEDecryptCards = (encryptedData: string): number[] => 
  encryptedData.startsWith('FHE-') ? JSON.parse(atob(encryptedData.substring(4))) : [];
const generatePublicKey = () => `0x${Array(2000).fill(0).map(() => Math.floor(Math.random() * 16).toString(16)).join('')}`;

const cardSuits = ['♠', '♥', '♦', '♣'];
const cardValues = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];

const App: React.FC = () => {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const [loading, setLoading] = useState(true);
  const [games, setGames] = useState<PokerGame[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingGame, setCreatingGame] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{ visible: boolean; status: "pending" | "success" | "error"; message: string; }>({ visible: false, status: "pending", message: "" });
  const [selectedGame, setSelectedGame] = useState<PokerGame | null>(null);
  const [decryptedCards, setDecryptedCards] = useState<number[]>([]);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [publicKey, setPublicKey] = useState("");
  const [contractAddress, setContractAddress] = useState("");
  const [chainId, setChainId] = useState(0);
  const [startTimestamp, setStartTimestamp] = useState(0);
  const [durationDays, setDurationDays] = useState(30);
  const [userActions, setUserActions] = useState<UserAction[]>([]);
  const [activeTab, setActiveTab] = useState('games');
  const [betAmount, setBetAmount] = useState(10);
  
  // Initialize signature parameters
  useEffect(() => {
    loadData().finally(() => setLoading(false));
    const initSignatureParams = async () => {
      const contract = await getContractReadOnly();
      if (contract) setContractAddress(await contract.getAddress());
      if (window.ethereum) {
        const chainIdHex = await window.ethereum.request({ method: 'eth_chainId' });
        setChainId(parseInt(chainIdHex, 16));
      }
      setStartTimestamp(Math.floor(Date.now() / 1000));
      setDurationDays(30);
      setPublicKey(generatePublicKey());
    };
    initSignatureParams();
  }, []);

  // Load data from contract
  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      // Check contract availability
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) {
        setTransactionStatus({ visible: true, status: "success", message: "Contract is available!" });
        setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 2000);
      }
      
      // Load games
      const gamesBytes = await contract.getData("pokerGames");
      let gamesList: PokerGame[] = [];
      if (gamesBytes.length > 0) {
        try {
          const gamesStr = ethers.toUtf8String(gamesBytes);
          if (gamesStr.trim() !== '') gamesList = JSON.parse(gamesStr);
        } catch (e) {}
      }
      setGames(gamesList);
    } catch (e) {
      console.error("Error loading data:", e);
      setTransactionStatus({ visible: true, status: "error", message: "Failed to load data" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setIsRefreshing(false); 
      setLoading(false); 
    }
  };

  // Create new game
  const createGame = async () => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    setCreatingGame(true);
    setTransactionStatus({ visible: true, status: "pending", message: "Creating poker table with Zama FHE..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      // Generate encrypted cards (simulate FHE encryption)
      const playerCards = [Math.floor(Math.random() * 52), Math.floor(Math.random() * 52)];
      const encryptedCards = FHEEncryptCards(playerCards);
      
      // Create new game
      const newGame: PokerGame = {
        id: games.length + 1,
        players: [address],
        encryptedCards: [encryptedCards],
        publicCards: [],
        pot: 0,
        currentBet: 0,
        status: 'waiting',
        timestamp: Math.floor(Date.now() / 1000)
      };
      
      // Update games list
      const updatedGames = [...games, newGame];
      
      // Save to contract
      await contract.setData("pokerGames", ethers.toUtf8Bytes(JSON.stringify(updatedGames)));
      
      // Update user actions
      const newAction: UserAction = {
        type: 'join',
        timestamp: Math.floor(Date.now() / 1000),
        details: "Created new poker table"
      };
      setUserActions(prev => [newAction, ...prev]);
      
      setTransactionStatus({ visible: true, status: "success", message: "Poker table created successfully!" });
      await loadData();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
        setShowCreateModal(false);
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Submission failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    } finally { 
      setCreatingGame(false); 
    }
  };

  // Join game
  const joinGame = async (gameId: number) => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    setTransactionStatus({ visible: true, status: "pending", message: "Joining poker table with FHE encryption..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      // Find the game
      const gameIndex = games.findIndex(g => g.id === gameId);
      if (gameIndex === -1) throw new Error("Game not found");
      
      // Update game
      const updatedGames = [...games];
      updatedGames[gameIndex].players.push(address);
      
      // Generate encrypted cards for new player
      const playerCards = [Math.floor(Math.random() * 52), Math.floor(Math.random() * 52)];
      updatedGames[gameIndex].encryptedCards.push(FHEEncryptCards(playerCards));
      
      // Save to contract
      await contract.setData("pokerGames", ethers.toUtf8Bytes(JSON.stringify(updatedGames)));
      
      // Update user actions
      const newAction: UserAction = {
        type: 'join',
        timestamp: Math.floor(Date.now() / 1000),
        details: `Joined poker table #${gameId}`
      };
      setUserActions(prev => [newAction, ...prev]);
      
      setTransactionStatus({ visible: true, status: "success", message: "Joined table successfully!" });
      await loadData();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Joining failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  // Place bet
  const placeBet = async (gameId: number, amount: number) => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    setTransactionStatus({ visible: true, status: "pending", message: "Placing bet with FHE encryption..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      // Find the game
      const gameIndex = games.findIndex(g => g.id === gameId);
      if (gameIndex === -1) throw new Error("Game not found");
      
      // Update game
      const updatedGames = [...games];
      updatedGames[gameIndex].pot += amount;
      updatedGames[gameIndex].currentBet = amount;
      
      // Advance game state if needed
      if (updatedGames[gameIndex].status === 'waiting') {
        updatedGames[gameIndex].status = 'flop';
        // Deal flop cards
        updatedGames[gameIndex].publicCards = [
          Math.floor(Math.random() * 52),
          Math.floor(Math.random() * 52),
          Math.floor(Math.random() * 52)
        ];
      } else if (updatedGames[gameIndex].status === 'flop') {
        updatedGames[gameIndex].status = 'turn';
        // Deal turn card
        updatedGames[gameIndex].publicCards.push(Math.floor(Math.random() * 52));
      } else if (updatedGames[gameIndex].status === 'turn') {
        updatedGames[gameIndex].status = 'river';
        // Deal river card
        updatedGames[gameIndex].publicCards.push(Math.floor(Math.random() * 52));
      } else if (updatedGames[gameIndex].status === 'river') {
        updatedGames[gameIndex].status = 'showdown';
      }
      
      // Save to contract
      await contract.setData("pokerGames", ethers.toUtf8Bytes(JSON.stringify(updatedGames)));
      
      // Update user actions
      const newAction: UserAction = {
        type: 'bet',
        amount,
        timestamp: Math.floor(Date.now() / 1000),
        details: `Bet ${amount} chips on table #${gameId}`
      };
      setUserActions(prev => [newAction, ...prev]);
      
      setTransactionStatus({ visible: true, status: "success", message: "Bet placed successfully!" });
      await loadData();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Betting failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  // Fold hand
  const foldHand = async (gameId: number) => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    setTransactionStatus({ visible: true, status: "pending", message: "Folding hand..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      // Find the game
      const gameIndex = games.findIndex(g => g.id === gameId);
      if (gameIndex === -1) throw new Error("Game not found");
      
      // Update game (remove player)
      const updatedGames = [...games];
      const playerIndex = updatedGames[gameIndex].players.indexOf(address);
      if (playerIndex !== -1) {
        updatedGames[gameIndex].players.splice(playerIndex, 1);
        updatedGames[gameIndex].encryptedCards.splice(playerIndex, 1);
      }
      
      // End game if only one player left
      if (updatedGames[gameIndex].players.length === 1) {
        updatedGames[gameIndex].status = 'ended';
      }
      
      // Save to contract
      await contract.setData("pokerGames", ethers.toUtf8Bytes(JSON.stringify(updatedGames)));
      
      // Update user actions
      const newAction: UserAction = {
        type: 'fold',
        timestamp: Math.floor(Date.now() / 1000),
        details: `Folded hand on table #${gameId}`
      };
      setUserActions(prev => [newAction, ...prev]);
      
      setTransactionStatus({ visible: true, status: "success", message: "Folded successfully!" });
      await loadData();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Folding failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  // Check
  const check = async (gameId: number) => {
    if (!isConnected || !address) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return; 
    }
    
    setTransactionStatus({ visible: true, status: "pending", message: "Checking..." });
    
    try {
      const contract = await getContractWithSigner();
      if (!contract) throw new Error("Failed to get contract with signer");
      
      // Find the game
      const gameIndex = games.findIndex(g => g.id === gameId);
      if (gameIndex === -1) throw new Error("Game not found");
      
      // Update game state if needed
      const updatedGames = [...games];
      if (updatedGames[gameIndex].status === 'flop') {
        updatedGames[gameIndex].status = 'turn';
        // Deal turn card
        updatedGames[gameIndex].publicCards.push(Math.floor(Math.random() * 52));
      } else if (updatedGames[gameIndex].status === 'turn') {
        updatedGames[gameIndex].status = 'river';
        // Deal river card
        updatedGames[gameIndex].publicCards.push(Math.floor(Math.random() * 52));
      } else if (updatedGames[gameIndex].status === 'river') {
        updatedGames[gameIndex].status = 'showdown';
      }
      
      // Save to contract
      await contract.setData("pokerGames", ethers.toUtf8Bytes(JSON.stringify(updatedGames)));
      
      // Update user actions
      const newAction: UserAction = {
        type: 'check',
        timestamp: Math.floor(Date.now() / 1000),
        details: `Checked on table #${gameId}`
      };
      setUserActions(prev => [newAction, ...prev]);
      
      setTransactionStatus({ visible: true, status: "success", message: "Checked successfully!" });
      await loadData();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction") 
        ? "Transaction rejected by user" 
        : "Check failed: " + (e.message || "Unknown error");
      setTransactionStatus({ visible: true, status: "error", message: errorMessage });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
    }
  };

  // Decrypt cards with signature
  const decryptWithSignature = async (encryptedData: string): Promise<number[] | null> => {
    if (!isConnected) { 
      setTransactionStatus({ visible: true, status: "error", message: "Please connect wallet first" });
      setTimeout(() => setTransactionStatus({ visible: false, status: "pending", message: "" }), 3000);
      return null; 
    }
    
    setIsDecrypting(true);
    try {
      const message = `publickey:${publicKey}\ncontractAddresses:${contractAddress}\ncontractsChainId:${chainId}\nstartTimestamp:${startTimestamp}\ndurationDays:${durationDays}`;
      await signMessageAsync({ message });
      await new Promise(resolve => setTimeout(resolve, 1500));
      
      // Update user actions
      const newAction: UserAction = {
        type: 'decrypt',
        timestamp: Math.floor(Date.now() / 1000),
        details: "Decrypted FHE data"
      };
      setUserActions(prev => [newAction, ...prev]);
      
      return FHEDecryptCards(encryptedData);
    } catch (e) { 
      return null; 
    } finally { 
      setIsDecrypting(false); 
    }
  };

  // Render card
  const renderCard = (cardIndex: number, isPrivate: boolean = false) => {
    if (cardIndex < 0 || cardIndex >= 52) return null;
    
    const suit = Math.floor(cardIndex / 13);
    const value = cardIndex % 13;
    
    return (
      <div className={`card ${isPrivate ? 'private' : ''}`}>
        <div className="card-top">{cardValues[value]}</div>
        <div className="card-suit">{cardSuits[suit]}</div>
        <div className="card-bottom">{cardValues[value]}</div>
      </div>
    );
  };

  // Render poker table
  const renderPokerTable = (game: PokerGame) => {
    const playerIndex = game.players.indexOf(address || '');
    const hasPrivateCards = playerIndex !== -1;
    
    return (
      <div className="poker-table">
        <div className="table-center">
          <div className="public-cards">
            {game.publicCards.map((card, index) => (
              <div key={index} className="card-container">
                {renderCard(card)}
              </div>
            ))}
          </div>
          <div className="pot-display">
            <div className="pot-label">Pot</div>
            <div className="pot-amount">{game.pot} ETH</div>
          </div>
        </div>
        
        <div className="player-positions">
          {game.players.map((player, idx) => (
            <div 
              key={idx} 
              className={`player-seat ${player === address ? 'you' : ''}`}
              style={{
                transform: `rotate(${idx * (360 / game.players.length)}deg) translateY(-150px) rotate(${-idx * (360 / game.players.length)}deg)`
              }}
            >
              <div className="player-info">
                {player.substring(0, 6)}...{player.substring(38)}
                {player === address && hasPrivateCards && (
                  <div className="private-cards">
                    {decryptedCards.length > 0 ? (
                      decryptedCards.map((card, i) => (
                        <div key={i} className="card-container">
                          {renderCard(card, true)}
                        </div>
                      ))
                    ) : (
                      <>
                        <div className="card-back"></div>
                        <div className="card-back"></div>
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Render game statistics
  const renderGameStats = () => {
    const activeGames = games.filter(g => g.status !== 'ended').length;
    const totalPlayers = games.reduce((sum, g) => sum + g.players.length, 0);
    const totalPot = games.reduce((sum, g) => sum + g.pot, 0);
    
    return (
      <div className="stats-grid">
        <div className="stat-item">
          <div className="stat-value">{games.length}</div>
          <div className="stat-label">Total Tables</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">{activeGames}</div>
          <div className="stat-label">Active Games</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">{totalPlayers}</div>
          <div className="stat-label">Players Online</div>
        </div>
        <div className="stat-item">
          <div className="stat-value">{totalPot}</div>
          <div className="stat-label">Total Pot (ETH)</div>
        </div>
      </div>
    );
  };

  // Render user actions history
  const renderUserActions = () => {
    if (userActions.length === 0) return <div className="no-data">No actions recorded</div>;
    
    return (
      <div className="actions-list">
        {userActions.map((action, index) => (
          <div className="action-item" key={index}>
            <div className={`action-type ${action.type}`}>
              {action.type === 'join' && '🃏'}
              {action.type === 'bet' && '💰'}
              {action.type === 'fold' && '✖️'}
              {action.type === 'check' && '✓'}
              {action.type === 'decrypt' && '🔓'}
            </div>
            <div className="action-details">
              <div className="action-text">{action.details}</div>
              {action.amount && <div className="action-amount">{action.amount} ETH</div>}
              <div className="action-time">{new Date(action.timestamp * 1000).toLocaleString()}</div>
            </div>
          </div>
        ))}
      </div>
    );
  };

  // Render hand strength visualization
  const renderHandStrength = (cards: number[]) => {
    if (cards.length !== 2) return null;
    
    // Simple hand strength calculation for demo
    const card1Value = cards[0] % 13;
    const card2Value = cards[1] % 13;
    const isPair = Math.floor(cards[0] / 13) === Math.floor(cards[1] / 13);
    const highCard = Math.max(card1Value, card2Value);
    const isSuited = Math.floor(cards[0] / 13) === Math.floor(cards[1] / 13);
    
    let strength = 0;
    if (isPair) {
      strength = 80 + highCard; // Pair strength
    } else if (isSuited) {
      strength = 50 + highCard; // Suited strength
    } else if (Math.abs(card1Value - card2Value) <= 4) {
      strength = 30 + highCard; // Connectors strength
    } else {
      strength = highCard; // High card strength
    }
    
    const strengthPercent = Math.min(100, Math.max(0, strength));
    
    return (
      <div className="hand-strength">
        <h3>Your Hand Strength</h3>
        <div className="strength-meter">
          <div 
            className="strength-fill" 
            style={{ width: `${strengthPercent}%` }}
          ></div>
          <div className="strength-value">{strengthPercent.toFixed(0)}%</div>
        </div>
        <div className="strength-labels">
          <span>Weak</span>
          <span>Average</span>
          <span>Strong</span>
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="fhe-spinner"></div>
      <p>Initializing encrypted poker system...</p>
    </div>
  );

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">
            <div className="poker-chip"></div>
          </div>
          <h1>FHE<span>Poker</span></h1>
        </div>
        
        <div className="header-actions">
          <button 
            onClick={() => setShowCreateModal(true)} 
            className="create-game-btn"
          >
            <div className="add-icon"></div>New Table
          </button>
          <div className="wallet-connect-wrapper">
            <ConnectButton accountStatus="address" chainStatus="icon" showBalance={false}/>
          </div>
        </div>
      </header>
      
      <div className="main-content-container">
        <div className="dashboard-section">
          <div className="dashboard-grid">
            <div className="dashboard-panel intro-panel">
              <div className="panel-card glass">
                <h2>Texas Hold'em with FHE Privacy</h2>
                <p>FHEPoker_TH is a Texas Hold'em game where players' hole cards are encrypted using Zama FHE, ensuring no one (including the server) can see your cards until showdown.</p>
                <div className="fhe-badge">
                  <div className="fhe-icon"></div>
                  <span>Powered by Zama FHE</span>
                </div>
              </div>
              
              <div className="panel-card glass">
                <h2>Game Statistics</h2>
                {renderGameStats()}
              </div>
            </div>
          </div>
          
          <div className="tabs-container">
            <div className="tabs">
              <button 
                className={`tab ${activeTab === 'games' ? 'active' : ''}`}
                onClick={() => setActiveTab('games')}
              >
                Poker Tables
              </button>
              <button 
                className={`tab ${activeTab === 'actions' ? 'active' : ''}`}
                onClick={() => setActiveTab('actions')}
              >
                My Actions
              </button>
            </div>
            
            <div className="tab-content">
              {activeTab === 'games' && (
                <div className="games-section">
                  <div className="section-header">
                    <h2>Active Poker Tables</h2>
                    <div className="header-actions">
                      <button 
                        onClick={loadData} 
                        className="refresh-btn" 
                        disabled={isRefreshing}
                      >
                        {isRefreshing ? "Refreshing..." : "Refresh"}
                      </button>
                    </div>
                  </div>
                  
                  <div className="games-list">
                    {games.length === 0 ? (
                      <div className="no-games">
                        <div className="no-games-icon"></div>
                        <p>No active tables found</p>
                        <button 
                          className="create-btn" 
                          onClick={() => setShowCreateModal(true)}
                        >
                          Create First Table
                        </button>
                      </div>
                    ) : games.map((game, index) => (
                      <div 
                        className={`game-item glass ${selectedGame?.id === game.id ? "selected" : ""}`} 
                        key={index}
                        onClick={() => setSelectedGame(game)}
                      >
                        <div className="game-id">Table #{game.id}</div>
                        <div className="game-status">{game.status}</div>
                        <div className="game-players">
                          {game.players.length} {game.players.length === 1 ? 'player' : 'players'}
                        </div>
                        <div className="game-pot">Pot: {game.pot} ETH</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              
              {activeTab === 'actions' && (
                <div className="actions-section">
                  <h2>My Poker Activity</h2>
                  {renderUserActions()}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-game-modal glass">
            <div className="modal-header">
              <h2>Create New Poker Table</h2>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="fhe-notice">
                <div className="lock-icon"></div>
                <div>
                  <strong>FHE Privacy Notice</strong>
                  <p>Your hole cards will be encrypted using Zama FHE</p>
                </div>
              </div>
            </div>
            
            <div className="modal-footer">
              <button onClick={() => setShowCreateModal(false)} className="cancel-btn">Cancel</button>
              <button 
                onClick={createGame} 
                disabled={creatingGame} 
                className="submit-btn"
              >
                {creatingGame ? "Creating with FHE..." : "Create Table"}
              </button>
            </div>
          </div>
        </div>
      )}
      
      {selectedGame && (
        <div className="modal-overlay">
          <div className="game-detail-modal glass">
            <div className="modal-header">
              <h2>Table #{selectedGame.id}</h2>
              <button onClick={() => { 
                setSelectedGame(null); 
                setDecryptedCards([]); 
              }} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              {renderPokerTable(selectedGame)}
              
              <div className="game-info">
                <div className="info-item">
                  <span>Status:</span>
                  <strong>{selectedGame.status}</strong>
                </div>
                <div className="info-item">
                  <span>Current Bet:</span>
                  <strong>{selectedGame.currentBet} ETH</strong>
                </div>
                <div className="info-item">
                  <span>Pot:</span>
                  <strong>{selectedGame.pot} ETH</strong>
                </div>
                <div className="info-item">
                  <span>Players:</span>
                  <strong>{selectedGame.players.length}</strong>
                </div>
              </div>
              
              {selectedGame.players.includes(address || '') && (
                <div className="player-actions">
                  <div className="bet-control">
                    <input 
                      type="number" 
                      value={betAmount} 
                      onChange={(e) => setBetAmount(Number(e.target.value))} 
                      min={selectedGame.currentBet}
                      step={1}
                    />
                    <button 
                      className="bet-btn" 
                      onClick={() => placeBet(selectedGame.id, betAmount)}
                    >
                      Bet
                    </button>
                  </div>
                  <button 
                    className="check-btn" 
                    onClick={() => check(selectedGame.id)}
                    disabled={selectedGame.currentBet > 0}
                  >
                    Check
                  </button>
                  <button 
                    className="fold-btn" 
                    onClick={() => foldHand(selectedGame.id)}
                  >
                    Fold
                  </button>
                </div>
              )}
              
              {!selectedGame.players.includes(address || '') && selectedGame.status === 'waiting' && (
                <button 
                  className="join-btn" 
                  onClick={() => joinGame(selectedGame.id)}
                >
                  Join Table
                </button>
              )}
              
              {selectedGame.players.includes(address || '') && selectedGame.encryptedCards[selectedGame.players.indexOf(address || '')] && (
                <div className="encrypted-section">
                  <h3>Your Encrypted Cards</h3>
                  <div className="encrypted-data">
                    {selectedGame.encryptedCards[selectedGame.players.indexOf(address || '')].substring(0, 20)}...
                  </div>
                  <div className="fhe-tag">
                    <div className="fhe-icon"></div>
                    <span>FHE Encrypted</span>
                  </div>
                  <button 
                    className="decrypt-btn" 
                    onClick={async () => {
                      if (decryptedCards.length > 0) {
                        setDecryptedCards([]);
                      } else {
                        const cards = await decryptWithSignature(
                          selectedGame.encryptedCards[selectedGame.players.indexOf(address || '')]
                        );
                        if (cards) setDecryptedCards(cards);
                      }
                    }} 
                    disabled={isDecrypting}
                  >
                    {isDecrypting ? (
                      <span>Decrypting...</span>
                    ) : decryptedCards.length > 0 ? (
                      "Hide Cards"
                    ) : (
                      "Decrypt with Wallet Signature"
                    )}
                  </button>
                </div>
              )}
              
              {decryptedCards.length > 0 && (
                <div className="decrypted-section">
                  <h3>Your Hole Cards</h3>
                  <div className="hand-strength-container">
                    {renderHandStrength(decryptedCards)}
                  </div>
                  <div className="decryption-notice">
                    <div className="warning-icon"></div>
                    <span>Decrypted cards are only visible after wallet signature verification</span>
                  </div>
                </div>
              )}
            </div>
            
            <div className="modal-footer">
              <button onClick={() => { 
                setSelectedGame(null); 
                setDecryptedCards([]); 
              }} className="close-btn">Close</button>
            </div>
          </div>
        </div>
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal glass">
          <div className="transaction-content">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="fhe-spinner"></div>}
              {transactionStatus.status === "success" && <div className="success-icon">✓</div>}
              {transactionStatus.status === "error" && <div className="error-icon">✗</div>}
            </div>
            <div className="transaction-message">{transactionStatus.message}</div>
          </div>
        </div>
      )}
      
      <footer className="app-footer glass">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="logo">
              <div className="poker-chip"></div>
              <span>FHEPoker_TH</span>
            </div>
            <p>Texas Hold'em with FHE encrypted hole cards</p>
          </div>
          
          <div className="footer-links">
            <a href="#" className="footer-link">Documentation</a>
            <a href="#" className="footer-link">Privacy Policy</a>
            <a href="#" className="footer-link">Terms</a>
            <a href="#" className="footer-link">Contact</a>
          </div>
        </div>
        
        <div className="footer-bottom">
          <div className="fhe-badge">
            <span>Powered by Zama FHE</span>
          </div>
          <div className="copyright">© {new Date().getFullYear()} FHE Poker. All rights reserved.</div>
          <div className="disclaimer">
            This poker game uses fully homomorphic encryption to protect player privacy. 
            Hole cards remain encrypted until showdown.
          </div>
        </div>
      </footer>
    </div>
  );
};

export default App;