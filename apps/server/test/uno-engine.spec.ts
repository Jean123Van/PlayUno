import { strict as assert } from 'node:assert';
import { describe, it } from 'node:test';
import {
  HouseRules,
  UnoCard,
  createDosDeck,
  createFlipDeck,
  createStandardDeck,
  evaluateDosMatch,
  getCardPoints,
} from '@uno/shared';
import {
  callUno,
  catchUno,
  createRoomState,
  dosEndTurn,
  dosMatch,
  dosPlaceCenter,
  drawCard,
  passTurn,
  playCard,
  removePlayerFromRoom,
  respondToChallenge,
  sanitizeSnapshotForPlayer,
  startRound,
} from '../src/game/uno-engine';
import { PlayerState, RoomState } from '../src/game/game.types';

function makePlayer(id: string, name: string, isHost = false): PlayerState {
  return {
    id,
    sessionToken: `token_${id}`,
    socketId: `sock_${id}`,
    name,
    avatarColor: '#ef4444',
    isHost,
    connected: true,
    isSpectator: false,
    hand: [],
    score: 0,
    wins: 0,
    calledUno: false,
    canBeCaught: false,
    disconnectTimer: null,
  };
}

function makeRoom(count: number, rules?: Partial<HouseRules>): RoomState {
  const host = makePlayer('p1', 'Alice', true);
  const room = createRoomState('ABCDE', 2, 10, host, rules);
  for (let i = 2; i <= count; i += 1) {
    room.players.push(makePlayer(`p${i}`, `Player${i}`));
  }
  return room;
}

function card(id: string, color: UnoCard['color'], value: UnoCard['value']): UnoCard {
  return { id, color, value };
}

describe('Uno Engine', () => {
  it('builds a standard 108-card deck', () => {
    const deck = createStandardDeck();
    assert.equal(deck.length, 108);
    assert.equal(deck.filter((c) => c.value === '0').length, 4);
    assert.equal(deck.filter((c) => c.value === 'wild').length, 4);
    assert.equal(deck.filter((c) => c.value === 'wild4').length, 4);
    assert.equal(deck.filter((c) => c.value === 'draw2').length, 8);
    assert.equal(getCardPoints(card('x', 'wild', 'wild4')), 50);
    assert.equal(getCardPoints(card('y', 'red', 'reverse')), 20);
    assert.equal(getCardPoints(card('z', 'blue', '7')), 7);
  });

  it('enforces minimum players when starting and deals 7 cards each', () => {
    const soloRoom = makeRoom(1);
    const failRes = startRound(soloRoom);
    assert.equal(failRes.ok, false);

    const tenPlayerRoom = makeRoom(10);
    const okRes = startRound(tenPlayerRoom);
    assert.equal(okRes.ok, true);
    for (const p of tenPlayerRoom.players) {
      assert.equal(p.hand.length, 7);
    }
    assert.equal(tenPlayerRoom.discardPile.length, 1);
  });

  it('treats Reverse as Skip in a 2-player game', () => {
    const room = makeRoom(2);
    room.phase = 'playing';
    room.discardPile = [card('top', 'red', '5')];
    room.activeColor = 'red';
    room.currentTurnPlayerId = 'p1';
    room.players[0].hand = [card('r1', 'red', 'reverse'), card('r2', 'blue', '9')];
    room.players[1].hand = [card('b1', 'red', '3'), card('b2', 'green', '4')];

    const res = playCard(room, 'p1', 'r1');
    assert.equal(res.ok, true);
    assert.equal(room.direction, -1);
    assert.equal(room.currentTurnPlayerId, 'p1');
  });

  it('supports stacking +2 and +4 when enabled', () => {
    const room = makeRoom(3, { stacking: true, challengeWild4: false });
    room.phase = 'playing';
    room.discardPile = [card('top', 'red', '5')];
    room.activeColor = 'red';
    room.currentTurnPlayerId = 'p1';
    room.players[0].hand = [card('p1_d2', 'red', 'draw2'), card('p1_x', 'green', '1')];
    room.players[1].hand = [card('p2_d2', 'blue', 'draw2'), card('p2_r', 'red', '9')];
    room.players[2].hand = [card('p3_w4', 'wild', 'wild4'), card('p3_y', 'yellow', '2')];

    assert.equal(playCard(room, 'p1', 'p1_d2').ok, true);
    assert.equal(room.pendingDrawStack, 2);
    assert.equal(room.currentTurnPlayerId, 'p2');
    // Cannot play regular matching card during stack.
    assert.equal(playCard(room, 'p2', 'p2_r').ok, false);
    // Can stack +2.
    assert.equal(playCard(room, 'p2', 'p2_d2').ok, true);
    assert.equal(room.pendingDrawStack, 4);
    assert.equal(room.currentTurnPlayerId, 'p3');
    // Can stack Wild +4 onto +2.
    assert.equal(playCard(room, 'p3', 'p3_w4', 'green').ok, true);
    assert.equal(room.pendingDrawStack, 8);
    assert.equal(room.currentTurnPlayerId, 'p1');
    // Drawing accepts full stack of 8.
    room.drawPile = Array.from({ length: 12 }, (_, i) => card(`d_${i}`, 'green', '0'));
    assert.equal(drawCard(room, 'p1').ok, true);
    assert.equal(room.players[0].hand.length, 9);
    assert.equal(room.pendingDrawStack, 0);
    assert.equal(room.currentTurnPlayerId, 'p2');
  });

  it('resolves Wild +4 bluff challenge and legal challenge accurately', () => {
    const room = makeRoom(2, { stacking: false, challengeWild4: true });
    room.phase = 'playing';
    room.discardPile = [card('top', 'red', '5')];
    room.activeColor = 'red';
    room.currentTurnPlayerId = 'p1';
    room.drawPile = Array.from({ length: 15 }, (_, i) => card(`d_${i}`, 'yellow', '1'));
    // p1 HAS a red card -> bluffing!
    room.players[0].hand = [card('w4', 'wild', 'wild4'), card('r9', 'red', '9')];
    room.players[1].hand = [card('g2', 'green', '2'), card('b3', 'blue', '3')];

    assert.equal(playCard(room, 'p1', 'w4', 'blue').ok, true);
    assert.ok(room.pendingChallenge);
    assert.equal(respondToChallenge(room, 'p2', true).ok, true);
    // Bluff caught: p1 drew 4, p2 keeps turn.
    assert.equal(room.players[0].hand.length, 5);
    assert.equal(room.players[1].hand.length, 2);
    assert.equal(room.currentTurnPlayerId, 'p2');

    // Now test legal Wild +4: p2 has NO blue card.
    room.players[1].hand = [card('w4_2', 'wild', 'wild4'), card('g9', 'green', '9')];
    assert.equal(playCard(room, 'p2', 'w4_2', 'green').ok, true);
    assert.equal(respondToChallenge(room, 'p1', true).ok, true);
    // Legal +4: p1 draws 6 (4 + 2), p2 keeps turn in 2-player game (next after skipped p1).
    assert.equal(room.players[0].hand.length, 11);
    assert.equal(room.currentTurnPlayerId, 'p2');
  });

  it('handles draw-1 playable pass vs non-playable auto-pass', () => {
    const room = makeRoom(2);
    room.phase = 'playing';
    room.discardPile = [card('top', 'red', '5')];
    room.activeColor = 'red';
    room.currentTurnPlayerId = 'p1';
    room.players[0].hand = [card('g1', 'green', '1'), card('b2', 'blue', '2')];
    room.players[1].hand = [card('y1', 'yellow', '1'), card('y2', 'yellow', '2')];
    // Top of draw pile is red 9 (playable).
    room.drawPile = [card('d1', 'green', '9'), card('d2', 'red', '9')];

    assert.equal(drawCard(room, 'p1').ok, true);
    assert.equal(room.currentTurnPlayerId, 'p1');
    assert.equal(room.hasDrawnThisTurn, true);
    assert.equal(passTurn(room, 'p1').ok, true);
    assert.equal(room.currentTurnPlayerId, 'p2');

    // Next draw is green 9 (not playable on red 5) -> auto-pass.
    assert.equal(drawCard(room, 'p2').ok, true);
    assert.equal(room.currentTurnPlayerId, 'p1');
  });

  it('handles UNO call, catch penalty, and round winning scores', () => {
    const room = makeRoom(2);
    room.phase = 'playing';
    room.discardPile = [card('top', 'red', '5')];
    room.activeColor = 'red';
    room.currentTurnPlayerId = 'p1';
    room.drawPile = [card('d1', 'blue', '3'), card('d2', 'green', '4')];
    room.players[0].hand = [card('r5', 'red', '8'), card('b8', 'blue', '8')];
    room.players[1].hand = [card('y5', 'yellow', '5'), card('w', 'wild', 'wild')];

    // p1 plays without calling UNO -> can be caught.
    assert.equal(playCard(room, 'p1', 'r5').ok, true);
    assert.equal(room.players[0].canBeCaught, true);
    assert.equal(catchUno(room, 'p2', 'p1').ok, true);
    assert.equal(room.players[0].hand.length, 3);

    // Pre-calling UNO protects player when dropping to 1.
    room.players[1].hand = [card('w2', 'wild', 'wild'), card('r2', 'red', '2')];
    assert.equal(callUno(room, 'p2').ok, true);
    assert.equal(playCard(room, 'p2', 'r2').ok, true);
    assert.equal(room.players[1].calledUno, true);
    assert.equal(room.players[1].canBeCaught, false);
    assert.equal(catchUno(room, 'p1', 'p2').ok, false);

    // p2 plays last card and wins the round.
    room.currentTurnPlayerId = 'p2';
    assert.equal(playCard(room, 'p2', 'w2', 'red').ok, true);
    assert.equal(room.phase, 'round_over');
    assert.equal(room.roundSummary?.winnerId, 'p2');
    assert.equal(room.players[1].wins, 1);
    assert.ok(room.players[1].score > 0);
  });

  it('sanitizes player snapshots and never leaks opponent hands', () => {
    const room = makeRoom(3);
    startRound(room);
    const snap = sanitizeSnapshotForPlayer(room, 'p1');
    assert.equal(snap.myHand.length, 7);
    assert.equal(snap.players.length, 3);
    for (const p of snap.players) {
      assert.equal('hand' in p, false);
      assert.equal('sessionToken' in p, false);
      assert.equal(p.cardCount, 7);
    }
  });

  it('transfers host and ends round cleanly when player leaves mid-game', () => {
    const room = makeRoom(2);
    startRound(room);
    removePlayerFromRoom(room, 'p1', 'left');
    assert.equal(room.players.length, 1);
    assert.equal(room.players[0].isHost, true);
    assert.equal(room.phase, 'round_over');
    assert.equal(room.roundSummary?.reason, 'player_left');
  });
});

describe('UNO Flip Engine', () => {
  it('builds a 112-card double-sided Flip deck with correct Light/Dark faces and scoring', () => {
    const deck = createFlipDeck();
    assert.equal(deck.length, 112);
    assert.equal(deck.filter((c) => c.value === 'draw1').length, 8);
    assert.equal(deck.filter((c) => c.value === 'flip').length, 8);
    assert.equal(deck.filter((c) => c.value === 'wild2').length, 4);
    assert.equal(deck.filter((c) => c.darkSide?.value === 'draw5').length, 8);
    assert.equal(deck.filter((c) => c.darkSide?.value === 'skip_everyone').length, 8);
    assert.equal(deck.filter((c) => c.darkSide?.value === 'wild_color').length, 4);

    assert.equal(
      getCardPoints({ id: 'a', color: 'red', value: 'draw1' }, 'flip', 'light'),
      10,
    );
    assert.equal(
      getCardPoints({ id: 'b', color: 'wild', value: 'wild' }, 'flip', 'light'),
      40,
    );
    assert.equal(
      getCardPoints(
        { id: 'c', color: 'red', value: '1', darkSide: { color: 'pink', value: 'skip_everyone' } },
        'flip',
        'dark',
      ),
      30,
    );
    assert.equal(
      getCardPoints(
        { id: 'd', color: 'red', value: '1', darkSide: { color: 'wild', value: 'wild_color' } },
        'flip',
        'dark',
      ),
      60,
    );
  });

  it('flips between Light and Dark side and resolves Skip Everyone, Draw 5, and Wild Draw Color', () => {
    const room = makeRoom(3, { gameVersion: 'flip', stacking: false, challengeWild4: false });
    room.phase = 'playing';
    room.flipSide = 'light';
    room.discardPile = [
      { id: 'top', color: 'red', value: '5', darkSide: { color: 'pink', value: '4' } },
    ];
    room.activeColor = 'red';
    room.currentTurnPlayerId = 'p1';
    room.drawPile = [
      { id: 'd1', color: 'blue', value: '1', darkSide: { color: 'teal', value: '7' } },
      { id: 'd2', color: 'red', value: '2', darkSide: { color: 'pink', value: '8' } },
      { id: 'd3', color: 'yellow', value: '3', darkSide: { color: 'orange', value: '2' } },
      { id: 'd4', color: 'green', value: '4', darkSide: { color: 'purple', value: '3' } },
      { id: 'd5', color: 'blue', value: '5', darkSide: { color: 'orange', value: '5' } },
      { id: 'd6', color: 'red', value: '6', darkSide: { color: 'orange', value: '6' } },
      { id: 'd7', color: 'green', value: '7', darkSide: { color: 'orange', value: '7' } },
      { id: 'd8', color: 'yellow', value: '8', darkSide: { color: 'orange', value: '8' } },
    ];

    room.players[0].hand = [
      { id: 'f1', color: 'red', value: 'flip', darkSide: { color: 'teal', value: '3' } },
      { id: 'x1', color: 'green', value: '2', darkSide: { color: 'purple', value: '9' } },
    ];
    room.players[1].hand = [
      { id: 'sa', color: 'blue', value: '2', darkSide: { color: 'teal', value: 'skip_everyone' } },
      { id: 'd5c', color: 'yellow', value: '3', darkSide: { color: 'teal', value: 'draw5' } },
      { id: 'wc', color: 'green', value: '4', darkSide: { color: 'wild', value: 'wild_color' } },
      { id: 'pad', color: 'red', value: '9', darkSide: { color: 'pink', value: '9' } },
    ];
    room.players[2].hand = [
      { id: 'p3a', color: 'red', value: '8', darkSide: { color: 'orange', value: '1' } },
    ];

    // p1 plays Flip -> switches to Dark side & teal!
    assert.equal(playCard(room, 'p1', 'f1').ok, true);
    assert.equal(room.flipSide, 'dark');
    assert.equal(room.activeColor, 'teal');
    assert.equal(room.currentTurnPlayerId, 'p2');

    // p2 plays Skip Everyone -> keeps turn!
    assert.equal(playCard(room, 'p2', 'sa').ok, true);
    assert.equal(room.currentTurnPlayerId, 'p2');

    // p2 plays Wild Draw Color choosing 'teal' -> p3 draws until a teal dark-side card!
    // Top of draw pile is d8(orange), d7(orange), d6(orange), d5(orange), d4(purple), d3(orange), d2(pink), d1(teal)
    assert.equal(playCard(room, 'p2', 'wc', 'teal').ok, true);
    assert.equal(room.players[2].hand.length, 9); // 1 + 8 drawn ending on teal d1
    assert.equal(room.currentTurnPlayerId, 'p1');
  });
});

describe('DOS Engine', () => {
  it('builds a 108-card DOS deck and starts with 2 center piles', () => {
    const deck = createDosDeck();
    assert.equal(deck.length, 108);
    assert.equal(deck.filter((c) => c.value === 'dos2').length, 12);
    assert.equal(deck.filter((c) => c.value === 'hash').length, 8);

    const room = makeRoom(3, { gameVersion: 'dos' });
    assert.equal(startRound(room).ok, true);
    assert.equal(room.dosCenterRow.length, 2);
    for (const p of room.players) {
      assert.equal(p.hand.length, 7);
    }
  });

  it('evaluates single, double, color bonus, Wild DOS, and Wild # matches accurately', () => {
    const red7 = card('c1', 'red', '7');
    assert.equal(evaluateDosMatch(red7, [card('a', 'blue', '7')]), 'single');
    assert.equal(evaluateDosMatch(red7, [card('a', 'red', '7')]), 'single_color');
    assert.equal(evaluateDosMatch(red7, [card('a', 'red', '3'), card('b', 'blue', '4')]), 'double');
    assert.equal(evaluateDosMatch(red7, [card('a', 'red', '3'), card('b', 'red', '4')]), 'double_color');
    assert.equal(evaluateDosMatch(red7, [card('a', 'wild', 'dos2'), card('b', 'red', '5')]), 'double_color');
    assert.equal(evaluateDosMatch(red7, [card('a', 'red', 'hash')]), 'single_color');
    assert.equal(evaluateDosMatch(red7, [card('a', 'green', '3'), card('b', 'green', '3')]), null);
  });

  it('handles Double Color Bonus draws, DOS! call/catch at 2 cards, and center refill', () => {
    const room = makeRoom(3, { gameVersion: 'dos' });
    room.phase = 'playing';
    room.currentTurnPlayerId = 'p1';
    room.dosCenterRow = [card('center1', 'red', '7'), card('center2', 'blue', '5')];
    room.drawPile = Array.from({ length: 10 }, (_, i) => card(`dr_${i}`, 'green', '3'));
    room.players[0].hand = [
      card('h1', 'red', '3'),
      card('h2', 'red', '4'),
      card('h3', 'yellow', '9'),
      card('h4', 'green', '6'),
    ];
    room.players[1].hand = [card('o1', 'blue', '1'), card('o2', 'blue', '2')];
    room.players[2].hand = [card('t1', 'green', '1'), card('t2', 'green', '2')];

    // p1 plays 3+4 (both red) on red 7 -> Double Color Match, drops to 2 cards without calling DOS!
    assert.equal(dosMatch(room, 'p1', 'center1', ['h1', 'h2']).ok, true);
    assert.equal(room.dosBonusDiscards, 1);
    assert.equal(room.dosDoubleColorBonuses, 1);
    assert.equal(room.players[0].canBeCaught, true);

    // Opponent catches p1 without DOS!
    assert.equal(catchUno(room, 'p2', 'p1').ok, true);
    assert.equal(room.players[0].hand.length, 4); // 2 + 2 penalty

    // p1 places bonus card and ends turn -> opponents draw 1 each & center row refills to 2+
    assert.equal(dosPlaceCenter(room, 'p1', 'h3').ok, true);
    assert.equal(dosEndTurn(room, 'p1').ok, true);
    assert.equal(room.players[1].hand.length, 3);
    assert.equal(room.players[2].hand.length, 3);
    assert.ok(room.dosCenterRow.length >= 2);
    assert.equal(room.currentTurnPlayerId, 'p2');
  });
});
