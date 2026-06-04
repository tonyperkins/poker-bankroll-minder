import { useState, useEffect } from 'react'
import { Trash2, X, Plus, RotateCcw, Award, Coins, ShieldAlert } from 'lucide-react'
import { cn } from '@/lib/utils'

// ── Types and Helper Constants ────────────────────────────────────────────────

interface Card {
  rank: number; // 2..14 (14 is Ace)
  suit: 's' | 'h' | 'd' | 'c';
}

const RANK_LABELS: Record<number, string> = {
  14: 'A', 13: 'K', 12: 'Q', 11: 'J', 10: '10',
  9: '9', 8: '8', 7: '7', 6: '6', 5: '5', 4: '4', 3: '3', 2: '2'
};

const SUIT_SYMBOLS: Record<string, string> = {
  s: '♠', h: '♥', d: '♦', c: '♣'
};

const SUITS = [
  { id: 's', symbol: '♠', label: 'Spades' },
  { id: 'h', symbol: '♥', label: 'Hearts' },
  { id: 'c', symbol: '♣', label: 'Clubs' },
  { id: 'd', symbol: '♦', label: 'Diamonds' },
] as const;

const RANKS = [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2];

// ── Hand Evaluator (5-Card & 7-Card) ──────────────────────────────────────────

function evaluate5CardHand(cards: Card[]): number {
  const sorted = [...cards].sort((a, b) => b.rank - a.rank);
  const ranks = sorted.map(c => c.rank);
  const suits = sorted.map(c => c.suit);

  const isFlush = suits.every(s => s === suits[0]);

  let isStraight = false;
  let straightHigh = 0;

  if (ranks[0] - ranks[4] === 4 && new Set(ranks).size === 5) {
    isStraight = true;
    straightHigh = ranks[0];
  } else if (ranks[0] === 14 && ranks[1] === 5 && ranks[2] === 4 && ranks[3] === 3 && ranks[4] === 2) {
    isStraight = true;
    straightHigh = 5; // wheel
  }

  const counts: Record<number, number> = {};
  for (const r of ranks) counts[r] = (counts[r] || 0) + 1;

  const freq = Object.entries(counts)
    .map(([rank, count]) => ({ rank: Number(rank), count }))
    .sort((a, b) => b.count - a.count || b.rank - a.rank);

  // Use base-15 powers so every kicker slot is independent
  // Max rank = 14; 14^5 = 537,824 — well within safe integer range
  const B = 15; // base
  if (isFlush && isStraight) return 8_000_000 + straightHigh;
  if (freq[0].count === 4)  return 7_000_000 + freq[0].rank * B + freq[1].rank;
  if (freq[0].count === 3 && freq[1].count === 2)
    return 6_000_000 + freq[0].rank * B + freq[1].rank;
  if (isFlush)
    return 5_000_000 + ranks[0] * B**4 + ranks[1] * B**3 + ranks[2] * B**2 + ranks[3] * B + ranks[4];
  if (isStraight) return 4_000_000 + straightHigh;
  if (freq[0].count === 3)
    return 3_000_000 + freq[0].rank * B**2 + freq[1].rank * B + freq[2].rank;
  if (freq[0].count === 2 && freq[1].count === 2)
    return 2_000_000 + freq[0].rank * B**2 + freq[1].rank * B + freq[2].rank;
  if (freq[0].count === 2)
    return 1_000_000 + freq[0].rank * B**3 + freq[1].rank * B**2 + freq[2].rank * B + freq[3].rank;
  return ranks[0] * B**4 + ranks[1] * B**3 + ranks[2] * B**2 + ranks[3] * B + ranks[4];
}

function evaluate7CardHand(cards: Card[]): number {
  let maxRank = 0;
  for (let i = 0; i < 7; i++) {
    for (let j = i + 1; j < 7; j++) {
      const combo: Card[] = [];
      for (let k = 0; k < 7; k++) {
        if (k !== i && k !== j) {
          combo.push(cards[k]);
        }
      }
      const rank = evaluate5CardHand(combo);
      if (rank > maxRank) {
        maxRank = rank;
      }
    }
  }
  return maxRank;
}

// ── Equity Calculator (exhaustive enumeration + MC fallback) ─────────────────
//
// Exhaustive enumeration is used whenever the number of runout combinations
// is ≤ MAX_EXACT combos.  This gives exact results (matching pokernews / 888 etc).
// For pre-flop with many players we fall back to Monte Carlo.
//
//  board cards  needed  deck size  combos (2-player pre-flop example)
//  ───────────  ──────  ─────────  ──────
//  5 (river)       0       n/a          1  (already complete)
//  4 (turn)        1        44         44
//  3 (flop)        2        45        990
//  0 (pre-flop)    5        48   ~1.7 M   (too slow for many players → MC)

const MAX_EXACT = 200_000; // enumerate up to this many runouts exactly

function buildDeck(exclude: Set<string>): Card[] {
  const suits: ('s' | 'h' | 'd' | 'c')[] = ['s', 'h', 'd', 'c'];
  const deck: Card[] = [];
  for (let r = 2; r <= 14; r++) {
    for (const s of suits) {
      const key = `${r}${s}`;
      if (!exclude.has(key)) deck.push({ rank: r, suit: s });
    }
  }
  return deck;
}

function scoreRunout(
  completedBoard: Card[],
  playerHands: Card[][],
  results: { wins: number; ties: number }[]
) {
  const numPlayers = playerHands.length;
  let maxRank = -1;
  let winners: number[] = [];
  for (let p = 0; p < numPlayers; p++) {
    const rank = evaluate7CardHand([...playerHands[p], ...completedBoard]);
    if (rank > maxRank) { maxRank = rank; winners = [p]; }
    else if (rank === maxRank) winners.push(p);
  }
  if (winners.length === 1) results[winners[0]].wins++;
  else for (const w of winners) results[w].ties++;
}

function runEquity(
  boardCards: Card[],
  playerHands: Card[][],
  mcIterations = 20_000
): { wins: number; ties: number; count: number }[] {
  const numPlayers = playerHands.length;
  const results = Array.from({ length: numPlayers }, () => ({ wins: 0, ties: 0 }));

  const known = new Set<string>();
  for (const c of boardCards) known.add(`${c.rank}${c.suit}`);
  for (const h of playerHands) for (const c of h) known.add(`${c.rank}${c.suit}`);

  const deck = buildDeck(known);
  const needed = 5 - boardCards.length;

  // Compute number of combinations C(deck.length, needed)
  function comb(n: number, k: number): number {
    if (k === 0) return 1;
    if (k > n) return 0;
    let result = 1;
    for (let i = 0; i < k; i++) result = result * (n - i) / (i + 1);
    return Math.round(result);
  }
  const totalCombos = comb(deck.length, needed);

  if (totalCombos <= MAX_EXACT) {
    // ── Exact enumeration ────────────────────────────────────────────────────
    let count = 0;
    function enumerate(start: number, chosen: Card[]) {
      if (chosen.length === needed) {
        scoreRunout([...boardCards, ...chosen], playerHands, results);
        count++;
        return;
      }
      const remaining = needed - chosen.length;
      for (let i = start; i <= deck.length - remaining; i++) {
        chosen.push(deck[i]);
        enumerate(i + 1, chosen);
        chosen.pop();
      }
    }
    enumerate(0, []);
    return results.map(r => ({ wins: r.wins, ties: r.ties, count }));
  }

  // ── Monte Carlo fallback (pre-flop with many players) ────────────────────
  const deckLen = deck.length;
  for (let iter = 0; iter < mcIterations; iter++) {
    const deckCopy = [...deck];
    for (let i = 0; i < needed; i++) {
      const randIdx = i + Math.floor(Math.random() * (deckLen - i));
      const temp = deckCopy[i]; deckCopy[i] = deckCopy[randIdx]; deckCopy[randIdx] = temp;
    }
    scoreRunout([...boardCards, ...deckCopy.slice(0, needed)], playerHands, results);
  }
  return results.map(r => ({ wins: r.wins, ties: r.ties, count: mcIterations }));
}


// ── Deal Payout Calculators ───────────────────────────────────────────────────

function calculateChipChop(players: { name: string; stack: number }[], payouts: number[]): number[] {
  const totalPrize = payouts.reduce((sum, p) => sum + p, 0);
  const totalStacks = players.reduce((sum, p) => sum + p.stack, 0);
  if (totalStacks === 0) return players.map(() => 0);

  const firstPrize = payouts[0] || 0;
  const chop = players.map(p => (p.stack / totalStacks) * totalPrize);

  // Cap at first prize and redistribute excess
  const capped = Array(players.length).fill(false);
  let attempts = 0;
  while (chop.some(amt => amt > firstPrize) && attempts < 10) {
    attempts++;
    let excess = 0;
    let uncappedStackSum = 0;

    for (let i = 0; i < chop.length; i++) {
      if (chop[i] > firstPrize) {
        excess += chop[i] - firstPrize;
        chop[i] = firstPrize;
        capped[i] = true;
      } else if (!capped[i]) {
        uncappedStackSum += players[i].stack;
      }
    }

    if (excess === 0 || uncappedStackSum === 0) break;

    for (let i = 0; i < chop.length; i++) {
      if (!capped[i]) {
        chop[i] += (players[i].stack / uncappedStackSum) * excess;
      }
    }
  }
  return chop;
}

function calculateICM(players: { name: string; stack: number }[], payouts: number[]): number[] {
  const stacks = players.map(p => p.stack);
  const numPlayers = stacks.length;
  const icmPayouts = Array(numPlayers).fill(0);

  function runICM(
    remainingPlayers: number[],
    currentPayoutIdx: number,
    probOfThisState: number
  ) {
    if (currentPayoutIdx >= payouts.length || remainingPlayers.length === 0) {
      return;
    }

    const totalRemainingStack = remainingPlayers.reduce((sum, pIdx) => sum + stacks[pIdx], 0);
    if (totalRemainingStack === 0) return;

    for (const pIdx of remainingPlayers) {
      const probPlayerGetsRank = stacks[pIdx] / totalRemainingStack;
      const branchProb = probOfThisState * probPlayerGetsRank;

      icmPayouts[pIdx] += branchProb * payouts[currentPayoutIdx];

      const nextRemaining = remainingPlayers.filter(idx => idx !== pIdx);
      runICM(nextRemaining, currentPayoutIdx + 1, branchProb);
    }
  }

  const playerIndices = Array.from({ length: numPlayers }, (_, i) => i);
  runICM(playerIndices, 0, 1.0);

  return icmPayouts;
}

// ── Main Page Component ───────────────────────────────────────────────────────

interface ToolsPageProps {
  embedded?: boolean
}

export function ToolsPage({ embedded = false }: ToolsPageProps) {
  const [activeTab, setActiveTab] = useState<'odds' | 'deal' | 'mratio'>('odds');

  // ── Odds Calculator State ──
  const [boardCards, setBoardCards] = useState<(Card | null)[]>([null, null, null, null, null]);
  const [playerHands, setPlayerHands] = useState<(Card | null)[][]>([
    [null, null]
  ]);
  const [activeSelection, setActiveSelection] = useState<{
    type: 'board' | 'player';
    index: number;
    cardIdx?: number;
  } | null>(null);
  const [simulationResults, setSimulationResults] = useState<{
    winPct: number;
    tiePct: number;
  }[] | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);

  // ── Deal Calculator State ──
  const [dealPlayers, setDealPlayers] = useState([
    { name: 'Player 1', stack: 100000 },
    { name: 'Player 2', stack: 60000 },
    { name: 'Player 3', stack: 40000 },
  ]);
  const [payoutInput, setPayoutInput] = useState('5000, 3000, 2000');

  // ── M-Ratio Calculator State ──
  const [mStack, setMStack] = useState('25000');
  const [mSmallBlind, setMSmallBlind] = useState('500');
  const [mBigBlind, setMBigBlind] = useState('1000');
  const [mAnte, setMAnte] = useState('100');
  const [mPlayers, setMPlayers] = useState('9');

  // ── Odds Simulation Effect ──
  useEffect(() => {
    if (activeTab !== 'odds') return;

    // Run only if at least 2 hands are completely selected
    const completeHandsCount = playerHands.filter(h => h[0] !== null && h[1] !== null).length;
    if (completeHandsCount < 2) {
      setSimulationResults(null);
      return;
    }

    setIsCalculating(true);
    const timer = setTimeout(() => {
      const activeBoard = boardCards.filter((c): c is Card => c !== null);

      // Simulate only the complete hands
      const handsToSimulate = playerHands.map(hand => {
        if (hand[0] !== null && hand[1] !== null) {
          return [hand[0], hand[1]];
        }
        return null;
      });

      const validHands = handsToSimulate.filter((h): h is Card[] => h !== null);

      if (validHands.length >= 2) {
        const results = runEquity(activeBoard, validHands);

        let validHandIdx = 0;
        const mappedResults = playerHands.map(hand => {
          if (hand[0] !== null && hand[1] !== null) {
            const res = results[validHandIdx++];
            return {
              winPct: (res.wins / res.count) * 100,
              tiePct: (res.ties / res.count) * 100
            };
          }
          return { winPct: 0, tiePct: 0 };
        });
        setSimulationResults(mappedResults);
      } else {
        setSimulationResults(null);
      }
      setIsCalculating(false);
    }, 60);

    return () => clearTimeout(timer);
  }, [boardCards, playerHands, activeTab]);

  // ── Auto-advance selection logic ──
  function handleSelectCard(card: Card) {
    if (!activeSelection) return;

    if (activeSelection.type === 'board') {
      const newBoard = [...boardCards];
      newBoard[activeSelection.index] = card;
      setBoardCards(newBoard);

      // Advance to next empty board card slot
      let nextIdx = activeSelection.index + 1;
      while (nextIdx < 5 && newBoard[nextIdx] !== null) {
        nextIdx++;
      }
      if (nextIdx < 5) {
        setActiveSelection({ type: 'board', index: nextIdx });
      } else {
        // Advance to first empty player slot
        const emptyPlayer = findFirstEmptyPlayerSlot(playerHands);
        if (emptyPlayer) {
          setActiveSelection(emptyPlayer);
        } else {
          setActiveSelection(null);
        }
      }
    } else {
      const pIdx = activeSelection.index;
      const cIdx = activeSelection.cardIdx!;

      const newHands = playerHands.map((hand, idx) => {
        if (idx === pIdx) {
          const newHand = [...hand];
          newHand[cIdx] = card;
          return newHand;
        }
        return hand;
      });
      setPlayerHands(newHands);

      // Advance
      if (cIdx === 0) {
        setActiveSelection({ type: 'player', index: pIdx, cardIdx: 1 });
      } else {
        const nextPlayerIdx = pIdx + 1;
        if (nextPlayerIdx < playerHands.length) {
          setActiveSelection({ type: 'player', index: nextPlayerIdx, cardIdx: 0 });
        } else {
          const emptySlot = findFirstEmptySlot(boardCards, newHands);
          if (emptySlot) {
            setActiveSelection(emptySlot);
          } else {
            setActiveSelection(null);
          }
        }
      }
    }
  }

  function findFirstEmptyPlayerSlot(hands: (Card | null)[][]) {
    for (let p = 0; p < hands.length; p++) {
      if (hands[p][0] === null) return { type: 'player' as const, index: p, cardIdx: 0 };
      if (hands[p][1] === null) return { type: 'player' as const, index: p, cardIdx: 1 };
    }
    return null;
  }

  function findFirstEmptySlot(board: (Card | null)[], hands: (Card | null)[][]) {
    for (let b = 0; b < board.length; b++) {
      if (board[b] === null) return { type: 'board' as const, index: b };
    }
    return findFirstEmptyPlayerSlot(hands);
  }

  function handleClearSlot() {
    if (!activeSelection) return;
    if (activeSelection.type === 'board') {
      const newBoard = [...boardCards];
      newBoard[activeSelection.index] = null;
      setBoardCards(newBoard);
    } else {
      const pIdx = activeSelection.index;
      const cIdx = activeSelection.cardIdx!;
      const newHands = playerHands.map((hand, idx) => {
        if (idx === pIdx) {
          const newHand = [...hand];
          newHand[cIdx] = null;
          return newHand;
        }
        return hand;
      });
      setPlayerHands(newHands);
    }
  }

  function handleResetOdds() {
    setBoardCards([null, null, null, null, null]);
    setPlayerHands([
      [null, null]
    ]);
    setActiveSelection(null);
    setSimulationResults(null);
  }

  function handleAddHand() {
    if (playerHands.length >= 6) return;
    setPlayerHands([...playerHands, [null, null]]);
  }

  function handleRemoveHand(pIdx: number) {
    if (playerHands.length <= 1) return;
    const newHands = playerHands.filter((_, idx) => idx !== pIdx);
    setPlayerHands(newHands);
    if (activeSelection?.type === 'player' && activeSelection.index === pIdx) {
      setActiveSelection(null);
    } else if (activeSelection?.type === 'player' && activeSelection.index > pIdx) {
      setActiveSelection({
        ...activeSelection,
        index: activeSelection.index - 1
      });
    }
  }

  // ── Render Helpers ──
  function renderCardSlot(card: Card | null, isActive: boolean, onClick: () => void) {
    if (!card) {
      return (
        <button
          type="button"
          onClick={onClick}
          className={cn(
            "w-[46px] h-[64px] rounded-lg border border-dashed border-zinc-700 bg-[#16161E] hover:border-zinc-500 transition-all flex items-center justify-center relative",
            isActive && "border-[#00A3FF] bg-[#00A3FF]/10 ring-1 ring-[#00A3FF]"
          )}
        />
      );
    }

    const isRed = card.suit === 'h' || card.suit === 'd';
    return (
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "w-[46px] h-[64px] rounded-lg bg-white border border-zinc-300 flex flex-col items-center justify-between py-1 px-1 shadow transition-all hover:scale-105 active:scale-95 text-zinc-900",
          isActive && "ring-2 ring-[#00A3FF]"
        )}
      >
        <span className="text-[13px] font-black self-start leading-none pl-0.5">{RANK_LABELS[card.rank]}</span>
        <span className={cn("text-2xl leading-none -mt-1", isRed ? "text-red-500" : "text-zinc-900")}>
          {SUIT_SYMBOLS[card.suit]}
        </span>
      </button>
    );
  }

  // Find cards already in play for visual disable state on the keyboard
  const usedCards = new Set<string>();
  for (const c of boardCards) {
    if (c) usedCards.add(`${c.rank}${c.suit}`);
  }
  for (const hand of playerHands) {
    for (const c of hand) {
      if (c) usedCards.add(`${c.rank}${c.suit}`);
    }
  }

  // Parse payouts from string
  const payouts = payoutInput
    .split(',')
    .map(s => parseFloat(s.trim()))
    .filter(n => !isNaN(n) && n > 0);

  // Compute deal chop results
  const chipChopResults = calculateChipChop(dealPlayers, payouts);
  const icmChopResults = calculateICM(dealPlayers, payouts);

  // M-ratio stats
  const stackVal = parseFloat(mStack) || 0;
  const sbVal = parseFloat(mSmallBlind) || 0;
  const bbVal = parseFloat(mBigBlind) || 0;
  const anteVal = parseFloat(mAnte) || 0;
  const playersVal = parseFloat(mPlayers) || 0;

  const orbitCost = sbVal + bbVal + (anteVal * playersVal);
  const mRatio = orbitCost > 0 ? stackVal / orbitCost : 0;

  // Action zone lookup
  let mZone = { name: 'Dead Zone', color: 'text-red-600 border-red-900 bg-red-950/20', desc: 'All-in is your only move. Blinds will eat you immediately.' };
  if (mRatio >= 20) {
    mZone = { name: 'Green Zone', color: 'text-[#4ADE80] border-emerald-900 bg-emerald-950/20', desc: 'Deep stack. Play your standard poker game.' };
  } else if (mRatio >= 10) {
    mZone = { name: 'Yellow Zone', color: 'text-amber-400 border-amber-900 bg-amber-950/20', desc: 'Warning zone. Open up your play. Look to steel blinds.' };
  } else if (mRatio >= 6) {
    mZone = { name: 'Orange Zone', color: 'text-orange-400 border-orange-900 bg-orange-950/20', desc: 'Danger zone. Avoid flat calling. Play tight but aggressive.' };
  } else if (mRatio >= 1) {
    mZone = { name: 'Red Zone', color: 'text-rose-500 border-rose-900 bg-rose-950/20', desc: 'Shove or fold zone. You have limited time. Push pre-flop.' };
  }

  return (
    <div className="flex flex-col gap-4 p-4 pb-24 min-h-[100dvh]">
      {/* Drawer overlay */}
      {activeSelection && (
        <div
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs transition-opacity duration-200"
          onClick={() => setActiveSelection(null)}
        />
      )}

      {/* Header — hidden when embedded inside MorePage's SubPage shell */}
      {!embedded && (
        <div className="flex items-center gap-3">
          <h1 className="text-2xl font-extrabold tracking-tight text-white leading-tight">
            Poker Tools
          </h1>
        </div>
      )}

      {/* Tabs list matching quick filter style */}
      <div className="flex border-b border-white/5 pb-0.5">
        {(['odds', 'deal', 'mratio'] as const).map(tabId => {
          const labels = { odds: 'ODDS', deal: 'DEAL', mratio: 'M-RATIO' };
          return (
            <button
              key={tabId}
              onClick={() => {
                setActiveTab(tabId);
                setActiveSelection(null);
              }}
              className={cn(
                "flex-1 text-center py-2.5 text-xs font-bold border-b-2 transition-all uppercase tracking-wider",
                activeTab === tabId
                  ? "border-[#22C55E] text-white"
                  : "border-transparent text-[#D4D4D8] hover:text-white"
              )}
            >
              {labels[tabId]}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Odds Calculator */}
      {activeTab === 'odds' && (
        <div className="flex flex-col gap-4">
          <div className="rounded-2xl bg-[#13131A] p-4 border border-white/5 shadow-xl flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-white uppercase tracking-wider">Board cards</h2>
              <button
                onClick={handleResetOdds}
                className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[var(--color-red)] hover:text-red-400 transition-colors"
              >
                <RotateCcw size={12} /> Clear all
              </button>
            </div>

            {/* Board card slots */}
            <div className="flex justify-between gap-1 mt-1 bg-[#1A1A22] p-3 rounded-xl border border-white/5">
              {boardCards.map((c, i) => {
                const isActive = activeSelection?.type === 'board' && activeSelection.index === i;
                return (
                  <div key={i} className="flex-1 flex justify-center">
                    {renderCardSlot(c, isActive, () => setActiveSelection({ type: 'board', index: i }))}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Player Hands list */}
          <div className="flex flex-col gap-3">
            <h2 className="text-xs font-bold text-[#D4D4D8] uppercase tracking-wider">Player hands</h2>

            {playerHands.map((hand, pIdx) => {
              const results = simulationResults?.[pIdx];
              const isComplete = hand[0] !== null && hand[1] !== null;

              return (
                <div
                  key={pIdx}
                  className={cn(
                    "relative rounded-xl bg-[#13131A] border border-white/5 p-3 flex items-center justify-between gap-3 transition-colors",
                    isCalculating && "opacity-75"
                  )}
                >
                  <div className="flex gap-2">
                    {renderCardSlot(
                      hand[0],
                      activeSelection?.type === 'player' && activeSelection.index === pIdx && activeSelection.cardIdx === 0,
                      () => setActiveSelection({ type: 'player', index: pIdx, cardIdx: 0 })
                    )}
                    {renderCardSlot(
                      hand[1],
                      activeSelection?.type === 'player' && activeSelection.index === pIdx && activeSelection.cardIdx === 1,
                      () => setActiveSelection({ type: 'player', index: pIdx, cardIdx: 1 })
                    )}
                  </div>

                  <div className="flex-1 flex justify-end gap-6 text-right pr-6">
                    <div className="flex flex-col">
                      <span className="text-[9px] font-bold text-[#D4D4D8] uppercase tracking-wider">Win</span>
                      <span className="text-sm font-extrabold text-[#4ADE80]">
                        {isComplete && results ? `${results.winPct.toFixed(2)}%` : '—'}
                      </span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[9px] font-bold text-[#D4D4D8] uppercase tracking-wider">Tie</span>
                      <span className="text-sm font-extrabold text-blue-400">
                        {isComplete && results ? `${results.tiePct.toFixed(2)}%` : '—'}
                      </span>
                    </div>
                  </div>

                  {playerHands.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveHand(pIdx)}
                      className="absolute top-1.5 right-1.5 text-zinc-500 hover:text-white transition-colors"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex gap-2 mt-1">
            <button
              onClick={handleAddHand}
              disabled={playerHands.length >= 6}
              className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-white/10 text-white font-bold text-xs bg-[#13131A] py-3 shadow hover:bg-white/5 transition-all disabled:opacity-50 disabled:pointer-events-none"
            >
              <Plus size={14} /> Add Hand
            </button>
            <button
              onClick={() => { }}
              className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-white/10 text-zinc-500 font-bold text-xs bg-[#13131A] py-3 shadow transition-all cursor-not-allowed opacity-50"
              title="Range calculator coming soon"
            >
              Add Range
            </button>
          </div>
        </div>
      )}

      {/* Tab 2: Deal Calculator */}
      {activeTab === 'deal' && (
        <div className="flex flex-col gap-4">
          <div className="rounded-2xl bg-[#13131A] p-4 border border-white/5 shadow-xl flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold text-[#D4D4D8] uppercase tracking-wider flex items-center gap-1">
                <Coins size={14} className="text-[#00A3FF]" /> Prize Payouts (comma separated)
              </h2>
            </div>
            <input
              type="text"
              value={payoutInput}
              onChange={e => setPayoutInput(e.target.value)}
              placeholder="e.g. 5000, 3000, 2000"
              className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 outline-none font-semibold focus:border-[#22C55E]"
            />
          </div>

          <div className="rounded-2xl bg-[#13131A] p-4 border border-white/5 shadow-xl flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-bold text-[#D4D4D8] uppercase tracking-wider flex items-center gap-1">
                <Award size={14} className="text-yellow-500" /> Player Stacks
              </h2>
              <button
                onClick={() => setDealPlayers([...dealPlayers, { name: `Player ${dealPlayers.length + 1}`, stack: 10000 }])}
                className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-[#22C55E]"
              >
                <Plus size={12} /> Add player
              </button>
            </div>

            <div className="flex flex-col gap-2">
              {dealPlayers.map((player, idx) => (
                <div key={idx} className="flex gap-2 items-center">
                  <input
                    type="text"
                    value={player.name}
                    onChange={e => {
                      const newPlayers = [...dealPlayers];
                      newPlayers[idx].name = e.target.value;
                      setDealPlayers(newPlayers);
                    }}
                    className="w-24 rounded-lg bg-[#1C1C24] px-2.5 py-1.5 text-xs text-white border border-white/5 outline-none"
                    placeholder="Player Name"
                  />
                  <input
                    type="number"
                    value={player.stack || ''}
                    onChange={e => {
                      const newPlayers = [...dealPlayers];
                      newPlayers[idx].stack = parseInt(e.target.value) || 0;
                      setDealPlayers(newPlayers);
                    }}
                    className="flex-1 rounded-lg bg-[#1C1C24] px-2.5 py-1.5 text-xs text-white border border-white/5 outline-none font-bold"
                    placeholder="Stack size"
                  />
                  {dealPlayers.length > 2 && (
                    <button
                      onClick={() => setDealPlayers(dealPlayers.filter((_, i) => i !== idx))}
                      className="p-1 text-zinc-500 hover:text-[var(--color-red)]"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Results table */}
          {payouts.length > 0 && (
            <div className="rounded-2xl bg-[#13131A] border border-white/5 p-4 shadow-xl flex flex-col gap-2.5">
              <h2 className="text-xs font-bold text-white uppercase tracking-wider">Calculated Deal Payouts</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-white/5 text-[#D4D4D8]">
                      <th className="py-2 font-bold uppercase">Player</th>
                      <th className="py-2 text-right font-bold uppercase">ICM Payout</th>
                      <th className="py-2 text-right font-bold uppercase">Chip Chop</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dealPlayers.map((player, idx) => (
                      <tr key={idx} className="border-b border-white/5 text-white">
                        <td className="py-2.5 font-semibold">{player.name}</td>
                        <td className="py-2.5 text-right font-bold text-[#4ADE80]">${(icmChopResults[idx] || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}</td>
                        <td className="py-2.5 text-right font-semibold text-blue-400">${(chipChopResults[idx] || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: M-Ratio cost-orbit calculator */}
      {activeTab === 'mratio' && (
        <div className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 bg-[#13131A] p-4 rounded-2xl border border-white/5 shadow-xl">
            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-bold text-[#D4D4D8] uppercase tracking-wider">Your Stack</label>
              <input
                type="number"
                value={mStack}
                onChange={e => setMStack(e.target.value)}
                className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 outline-none font-bold focus:border-[#22C55E]"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-bold text-[#D4D4D8] uppercase tracking-wider">Table Players</label>
              <input
                type="number"
                value={mPlayers}
                onChange={e => setMPlayers(e.target.value)}
                className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 outline-none font-bold focus:border-[#22C55E]"
              />
            </div>

            <div className="flex flex-col gap-1 mt-1">
              <label className="text-[10px] font-bold text-[#D4D4D8] uppercase tracking-wider">Small Blind</label>
              <input
                type="number"
                value={mSmallBlind}
                onChange={e => setMSmallBlind(e.target.value)}
                className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 outline-none font-semibold focus:border-[#22C55E]"
              />
            </div>

            <div className="flex flex-col gap-1 mt-1">
              <label className="text-[10px] font-bold text-[#D4D4D8] uppercase tracking-wider">Big Blind</label>
              <input
                type="number"
                value={mBigBlind}
                onChange={e => setMBigBlind(e.target.value)}
                className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 outline-none font-semibold focus:border-[#22C55E]"
              />
            </div>

            <div className="flex flex-col col-span-2 gap-1 mt-1">
              <label className="text-[10px] font-bold text-[#D4D4D8] uppercase tracking-wider">Ante per player</label>
              <input
                type="number"
                value={mAnte}
                onChange={e => setMAnte(e.target.value)}
                className="w-full rounded-xl bg-[#1C1C24] p-3 text-sm text-white border border-white/5 outline-none font-semibold focus:border-[#22C55E]"
              />
            </div>
          </div>

          {/* Orbit results card */}
          {orbitCost > 0 && (
            <div className="rounded-2xl bg-[#13131A] border border-white/5 p-5 shadow-xl flex flex-col gap-4">
              <div className="flex justify-between items-center border-b border-white/5 pb-3">
                <div>
                  <p className="text-[10px] font-bold text-[#D4D4D8] uppercase tracking-wider">Cost per orbit</p>
                  <p className="text-xl font-black text-white">{orbitCost.toLocaleString()}</p>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-bold text-[#D4D4D8] uppercase tracking-wider">M-Ratio</p>
                  <p className="text-2xl font-black text-[#22C55E]">{mRatio.toFixed(1)}</p>
                </div>
              </div>

              {/* Action zone detail */}
              <div className={cn("p-4 rounded-xl border flex gap-3 items-start", mZone.color)}>
                <ShieldAlert size={20} className="shrink-0 mt-0.5" />
                <div className="flex flex-col gap-1">
                  <h3 className="text-xs font-black uppercase tracking-wider">{mZone.name}</h3>
                  <p className="text-xs leading-relaxed font-semibold opacity-90">{mZone.desc}</p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Floating Card Selector Sheet drawer */}
      {activeSelection && (
        <div className="fixed bottom-0 left-0 right-0 z-50 rounded-t-2xl border-t border-white/10 bg-[#14141E] p-4 pb-8 animate-in slide-in-from-bottom-20 duration-200">
          <div className="w-10 h-1 bg-white/20 rounded-full mx-auto mb-3" />

          <div className="flex items-center justify-between mb-3 px-1">
            <h3 className="text-xs font-black uppercase tracking-wider text-white">
              Select card for {activeSelection.type === 'board' ? `Board [slot ${activeSelection.index + 1}]` : `Player ${activeSelection.index + 1}`}
            </h3>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleClearSlot}
                className="px-2.5 py-1.5 rounded-lg border border-white/10 text-white text-[11px] font-bold bg-white/5 hover:bg-white/10 active:scale-95 transition-all"
              >
                Clear Card
              </button>
              <button
                type="button"
                onClick={() => setActiveSelection(null)}
                className="px-3 py-1.5 rounded-lg bg-[#22C55E] text-white text-[11px] font-bold hover:bg-[#16A34A] active:scale-95 transition-all"
              >
                Done
              </button>
            </div>
          </div>

          {/* Virtual Card Keyboard */}
          <div className="flex flex-col gap-2.5 pt-1 pr-1">
            {SUITS.map(suitInfo => {
              const isRed = suitInfo.id === 'h' || suitInfo.id === 'd';
              const colorClass = isRed ? 'text-red-500' : 'text-zinc-950';

              return (
                <div key={suitInfo.id} className="flex gap-1 overflow-x-auto pb-1 scrollbar-none snap-x snap-mandatory">
                  {RANKS.map(rank => {
                    const isUsed = usedCards.has(`${rank}${suitInfo.id}`);
                    const rankLabel = RANK_LABELS[rank];
                    const isSlotOccupied = activeSelection.type === 'board'
                      ? boardCards[activeSelection.index]?.rank === rank && boardCards[activeSelection.index]?.suit === suitInfo.id
                      : playerHands[activeSelection.index]?.[activeSelection.cardIdx!]?.rank === rank && playerHands[activeSelection.index]?.[activeSelection.cardIdx!]?.suit === suitInfo.id;

                    return (
                      <button
                        key={rank}
                        disabled={isUsed && !isSlotOccupied}
                        onClick={() => handleSelectCard({ rank, suit: suitInfo.id })}
                        className={cn(
                          "flex flex-col items-center justify-between py-1 px-1 w-8 h-12 rounded-lg transition-all border shrink-0 snap-start",
                          isSlotOccupied
                            ? "bg-[#00A3FF]/20 border-[#00A3FF] text-[#00A3FF]"
                            : isUsed
                              ? "bg-black/40 border-white/5 text-zinc-700 opacity-20"
                              : "bg-white border-zinc-200 shadow hover:scale-105 active:scale-95 text-zinc-900"
                        )}
                      >
                        <span className={cn("text-xl font-black leading-none", isSlotOccupied && "text-[#00A3FF]")}>{rankLabel}</span>
                        <span className={cn("text-base leading-none", isSlotOccupied ? "text-[#00A3FF]" : colorClass)}>
                          {suitInfo.symbol}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  )
}
export default ToolsPage
