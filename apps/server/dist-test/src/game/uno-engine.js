"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.shuffle = shuffle;
exports.sanitizeHouseRules = sanitizeHouseRules;
exports.pickAvatarColor = pickAvatarColor;
exports.makeActionLog = makeActionLog;
exports.createRoomState = createRoomState;
exports.getActivePlayers = getActivePlayers;
exports.findPlayerById = findPlayerById;
exports.getNextActivePlayerId = getNextActivePlayerId;
exports.drawOneCardFromPile = drawOneCardFromPile;
exports.drawMultipleCards = drawMultipleCards;
exports.getTopDiscard = getTopDiscard;
exports.startRound = startRound;
exports.getPlayableCardIds = getPlayableCardIds;
exports.chooseStartingColor = chooseStartingColor;
exports.playCard = playCard;
exports.dosMatch = dosMatch;
exports.dosPlaceCenter = dosPlaceCenter;
exports.dosEndTurn = dosEndTurn;
exports.respondToChallenge = respondToChallenge;
exports.drawCard = drawCard;
exports.passTurn = passTurn;
exports.callUno = callUno;
exports.catchUno = catchUno;
exports.handleTurnTimeout = handleTurnTimeout;
exports.resetScores = resetScores;
exports.removePlayerFromRoom = removePlayerFromRoom;
exports.sanitizeSnapshotForPlayer = sanitizeSnapshotForPlayer;
const crypto_1 = require("crypto");
const shared_1 = require("@uno/shared");
const STARTING_HAND_SIZE = 7;
function shuffle(items) {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i -= 1) {
        const j = (0, crypto_1.randomInt)(i + 1);
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
    }
    return arr;
}
/**
 * Randomly pairs Light and Dark faces on a 112-card UNO Flip deck so every round
 * has unpredictable flip combinations, while keeping 'flip' cards paired with colored backs.
 */
function buildShuffledFlipDeck() {
    const base = (0, shared_1.createFlipDeck)();
    const darkFaces = shuffle(base.map((c) => c.darkSide));
    // Ensure no Flip card has a Wild on its dark side so flipping always yields a concrete color.
    const coloredIndices = [];
    for (let i = 0; i < darkFaces.length; i += 1) {
        if (darkFaces[i].color !== 'wild')
            coloredIndices.push(i);
    }
    for (let i = 0; i < base.length; i += 1) {
        if (base[i].value === 'flip' && darkFaces[i].color === 'wild') {
            const swapWith = coloredIndices.find((idx) => base[idx].value !== 'flip' && darkFaces[idx].color !== 'wild');
            if (swapWith !== undefined) {
                const tmp = darkFaces[i];
                darkFaces[i] = darkFaces[swapWith];
                darkFaces[swapWith] = tmp;
            }
        }
    }
    return shuffle(base.map((card, idx) => ({
        ...card,
        darkSide: darkFaces[idx],
    })));
}
function sanitizeHouseRules(input, base = shared_1.DEFAULT_HOUSE_RULES) {
    const next = { ...base };
    if (!input)
        return next;
    if (input.gameVersion && shared_1.GAME_VERSIONS.includes(input.gameVersion)) {
        next.gameVersion = input.gameVersion;
    }
    if (typeof input.stacking === 'boolean') {
        next.stacking = input.stacking;
    }
    if (typeof input.drawUntilPlayable === 'boolean') {
        next.drawUntilPlayable = input.drawUntilPlayable;
    }
    if (typeof input.challengeWild4 === 'boolean') {
        next.challengeWild4 = input.challengeWild4;
    }
    if (input.turnTimerSeconds === 0 ||
        input.turnTimerSeconds === 15 ||
        input.turnTimerSeconds === 30 ||
        input.turnTimerSeconds === 60) {
        next.turnTimerSeconds = input.turnTimerSeconds;
    }
    if (input.targetScore === 0 || input.targetScore === 200 || input.targetScore === 500) {
        next.targetScore = input.targetScore;
    }
    return next;
}
function pickAvatarColor(existingPlayers) {
    const used = new Set(existingPlayers.map((p) => p.avatarColor));
    const free = shared_1.AVATAR_PALETTE.find((color) => !used.has(color));
    if (free)
        return free;
    return shared_1.AVATAR_PALETTE[existingPlayers.length % shared_1.AVATAR_PALETTE.length];
}
function makeActionLog(type, text, color, meta) {
    return {
        id: (0, crypto_1.randomUUID)(),
        type,
        text,
        color,
        meta,
        timestamp: Date.now(),
    };
}
function getCallThreshold(room) {
    return shared_1.GAME_VERSION_INFO[room.rules.gameVersion].callThreshold;
}
function getCallWord(room) {
    return shared_1.GAME_VERSION_INFO[room.rules.gameVersion].callWord;
}
function createRoomState(code, minPlayers, maxPlayers, host, rules) {
    return {
        code,
        phase: 'lobby',
        rules: sanitizeHouseRules(rules, shared_1.DEFAULT_HOUSE_RULES),
        flipSide: 'light',
        minPlayers,
        maxPlayers,
        hostId: host.id,
        roundNumber: 0,
        players: [host],
        drawPile: [],
        discardPile: [],
        activeColor: null,
        currentTurnPlayerId: null,
        direction: 1,
        hasDrawnThisTurn: false,
        mustChooseStartingColor: false,
        pendingChallenge: null,
        pendingDrawStack: 0,
        pendingDrawType: null,
        turnDeadlineAt: null,
        turnTimer: null,
        lastAction: makeActionLog('system', `${host.name} created the room.`),
        roundSummary: null,
        matchWinnerId: null,
        chat: [],
        lastActivityAt: Date.now(),
        dosCenterRow: [],
        dosBonusDiscards: 0,
        dosMatchesThisTurn: 0,
        dosDoubleColorBonuses: 0,
    };
}
function getActivePlayers(room) {
    return room.players.filter((p) => !p.isSpectator);
}
function findPlayerById(room, playerId) {
    return room.players.find((p) => p.id === playerId);
}
function getNextActivePlayerId(room, fromPlayerId, steps = 1) {
    const active = getActivePlayers(room);
    if (active.length === 0)
        return null;
    if (active.length === 1)
        return active[0].id;
    const startIdx = active.findIndex((p) => p.id === fromPlayerId);
    const safeStart = startIdx === -1 ? 0 : startIdx;
    const offset = (safeStart + room.direction * steps) % active.length;
    const nextIdx = (offset + active.length) % active.length;
    return active[nextIdx].id;
}
function drawOneCardFromPile(room) {
    if (room.drawPile.length === 0) {
        if (room.rules.gameVersion === 'dos') {
            if (room.discardPile.length === 0)
                return null;
            room.drawPile = shuffle(room.discardPile);
            room.discardPile = [];
        }
        else {
            if (room.discardPile.length <= 1) {
                return null;
            }
            const topCard = room.discardPile.pop();
            room.drawPile = shuffle(room.discardPile);
            room.discardPile = [topCard];
        }
    }
    return room.drawPile.pop() ?? null;
}
function drawMultipleCards(room, player, count) {
    let drawn = 0;
    for (let i = 0; i < count; i += 1) {
        const card = drawOneCardFromPile(room);
        if (!card)
            break;
        player.hand.push(card);
        drawn += 1;
    }
    if (player.hand.length > getCallThreshold(room)) {
        player.calledUno = false;
        player.canBeCaught = false;
    }
    return drawn;
}
function drawUntilColor(room, player, targetColor) {
    let drawn = 0;
    while (drawn < 112) {
        const card = drawOneCardFromPile(room);
        if (!card)
            break;
        player.hand.push(card);
        drawn += 1;
        const face = (0, shared_1.getCardFace)(card, room.flipSide);
        if (face.color === targetColor) {
            break;
        }
    }
    if (player.hand.length > getCallThreshold(room)) {
        player.calledUno = false;
        player.canBeCaught = false;
    }
    return drawn;
}
function clearAllCatchFlags(room) {
    for (const player of room.players) {
        player.canBeCaught = false;
    }
}
function updateCallStatusAfterPlaying(room, player, callFlag) {
    const threshold = getCallThreshold(room);
    if (player.hand.length === threshold) {
        if (callFlag || player.calledUno) {
            player.calledUno = true;
            player.canBeCaught = false;
        }
        else {
            player.calledUno = false;
            player.canBeCaught = true;
        }
    }
    else if (player.hand.length > threshold) {
        player.calledUno = false;
        player.canBeCaught = false;
    }
    else {
        player.calledUno = false;
        player.canBeCaught = false;
    }
}
function getTopDiscard(room) {
    return room.discardPile.length > 0 ? room.discardPile[room.discardPile.length - 1] : null;
}
function startRound(room) {
    if (room.players.length < room.minPlayers) {
        return {
            ok: false,
            error: `Need at least ${room.minPlayers} players to start.`,
        };
    }
    // If the previous match ended due to hitting targetScore, reset scores for a fresh match.
    if (room.matchWinnerId) {
        for (const p of room.players) {
            p.score = 0;
            p.wins = 0;
        }
        room.roundNumber = 0;
        room.matchWinnerId = null;
    }
    // Promote spectators into the new round.
    for (const player of room.players) {
        player.isSpectator = false;
        player.hand = [];
        player.calledUno = false;
        player.canBeCaught = false;
    }
    const active = getActivePlayers(room);
    const version = room.rules.gameVersion;
    room.roundNumber += 1;
    room.phase = 'playing';
    room.flipSide = 'light';
    room.roundSummary = null;
    room.direction = 1;
    room.hasDrawnThisTurn = false;
    room.mustChooseStartingColor = false;
    room.pendingChallenge = null;
    room.pendingDrawStack = 0;
    room.pendingDrawType = null;
    room.discardPile = [];
    room.activeColor = null;
    room.dosCenterRow = [];
    room.dosBonusDiscards = 0;
    room.dosMatchesThisTurn = 0;
    room.dosDoubleColorBonuses = 0;
    if (version === 'flip') {
        room.drawPile = buildShuffledFlipDeck();
    }
    else if (version === 'dos') {
        room.drawPile = shuffle((0, shared_1.createDosDeck)());
    }
    else {
        room.drawPile = shuffle((0, shared_1.createStandardDeck)());
    }
    for (let i = 0; i < STARTING_HAND_SIZE; i += 1) {
        for (const player of active) {
            const card = drawOneCardFromPile(room);
            if (card)
                player.hand.push(card);
        }
    }
    // Pick a random starting player.
    const firstPlayer = active[(0, crypto_1.randomInt)(active.length)];
    room.currentTurnPlayerId = firstPlayer.id;
    // DOS setup: draw 2 face-up center piles.
    if (version === 'dos') {
        for (let i = 0; i < 2; i += 1) {
            const c = drawOneCardFromPile(room);
            if (c)
                room.dosCenterRow.push(c);
        }
        if (room.dosCenterRow.length === 0) {
            return { ok: false, error: 'Failed to initialize DOS center row.' };
        }
        room.lastAction = makeActionLog('system', `DOS Round ${room.roundNumber} started! Match either center pile. ${firstPlayer.name}'s turn.`);
        room.lastActivityAt = Date.now();
        return { ok: true };
    }
    // Standard & Flip setup: flip starting discard; Wild Draw cards cannot start the game.
    let startCard = drawOneCardFromPile(room);
    let safety = 0;
    while (startCard &&
        safety < 50 &&
        (startCard.value === 'wild4' ||
            startCard.value === 'wild2' ||
            startCard.value === 'wild_color')) {
        room.drawPile.unshift(startCard);
        room.drawPile = shuffle(room.drawPile);
        startCard = drawOneCardFromPile(room);
        safety += 1;
    }
    if (!startCard) {
        return { ok: false, error: 'Failed to initialize deck.' };
    }
    room.discardPile.push(startCard);
    if (startCard.color === 'wild') {
        const sideColors = (0, shared_1.getColorsForSide)(room.flipSide);
        room.activeColor = sideColors[(0, crypto_1.randomInt)(sideColors.length)];
        room.mustChooseStartingColor = true;
        room.lastAction = makeActionLog('system', `Round ${room.roundNumber} started with a Wild! ${firstPlayer.name} chooses the color.`);
    }
    else {
        room.activeColor = startCard.color;
        if (startCard.value === 'skip') {
            const nextId = getNextActivePlayerId(room, firstPlayer.id, 1);
            room.currentTurnPlayerId = nextId;
            room.lastAction = makeActionLog('skip', `Starting card is ${(0, shared_1.describeCard)(startCard, room.flipSide)} — ${firstPlayer.name} is skipped!`, startCard.color, { targetId: firstPlayer.id, skipped: true });
        }
        else if (startCard.value === 'reverse') {
            room.direction = -1;
            const nextId = active.length === 2
                ? getNextActivePlayerId(room, firstPlayer.id, 1)
                : firstPlayer.id;
            room.currentTurnPlayerId = nextId;
            room.lastAction = makeActionLog('reverse', `Starting card is ${(0, shared_1.describeCard)(startCard, room.flipSide)} — direction reversed!`, startCard.color, { reversed: true });
        }
        else if (startCard.value === 'draw1') {
            const drawn = drawMultipleCards(room, firstPlayer, 1);
            room.currentTurnPlayerId = getNextActivePlayerId(room, firstPlayer.id, 1);
            room.lastAction = makeActionLog('draw', `Starting card is ${(0, shared_1.describeCard)(startCard, room.flipSide)} — ${firstPlayer.name} draws 1 and is skipped!`, startCard.color, { targetId: firstPlayer.id, drawCount: drawn, penaltyDraw: true, skipped: true });
        }
        else if (startCard.value === 'draw2') {
            const drawn = drawMultipleCards(room, firstPlayer, 2);
            room.currentTurnPlayerId = getNextActivePlayerId(room, firstPlayer.id, 1);
            room.lastAction = makeActionLog('draw', `Starting card is ${(0, shared_1.describeCard)(startCard, room.flipSide)} — ${firstPlayer.name} draws 2 and is skipped!`, startCard.color, { targetId: firstPlayer.id, drawCount: drawn, penaltyDraw: true, skipped: true });
        }
        else if (startCard.value === 'flip' && version === 'flip') {
            room.flipSide = 'dark';
            const darkFace = (0, shared_1.getCardFace)(startCard, 'dark');
            const sideColors = (0, shared_1.getColorsForSide)('dark');
            room.activeColor =
                darkFace.color === 'wild'
                    ? sideColors[(0, crypto_1.randomInt)(sideColors.length)]
                    : darkFace.color;
            room.lastAction = makeActionLog('flip', `Starting card is Flip! Game immediately flips to the DARK side (${shared_1.COLOR_LABELS[room.activeColor]})!`, room.activeColor, { flipWave: true, flippedTo: 'dark' });
        }
        else {
            room.lastAction = makeActionLog('system', `Round ${room.roundNumber} started! First card is ${(0, shared_1.describeCard)(startCard, room.flipSide)}. ${firstPlayer.name}'s turn.`, startCard.color);
        }
    }
    room.lastActivityAt = Date.now();
    return { ok: true };
}
function getPlayableCardIds(room, player) {
    if (room.phase !== 'playing')
        return [];
    if (player.isSpectator)
        return [];
    if (room.currentTurnPlayerId !== player.id)
        return [];
    if (room.rules.gameVersion === 'dos') {
        if (room.dosBonusDiscards > 0) {
            return player.hand.map((c) => c.id);
        }
        return (0, shared_1.getDosPlayableCardIds)(player.hand, room.dosCenterRow);
    }
    if (room.mustChooseStartingColor)
        return [];
    if (room.pendingChallenge)
        return [];
    const top = getTopDiscard(room);
    if (!top || !room.activeColor)
        return [];
    return player.hand
        .filter((card) => (0, shared_1.canPlayCard)(card, top, room.activeColor, {
        pendingDrawStack: room.pendingDrawStack,
        pendingDrawType: room.pendingDrawType,
        rules: room.rules,
        flipSide: room.flipSide,
    }))
        .map((card) => card.id);
}
function chooseStartingColor(room, playerId, color) {
    if (room.phase !== 'playing') {
        return { ok: false, error: 'Game is not in progress.' };
    }
    if (!room.mustChooseStartingColor) {
        return { ok: false, error: 'No starting color selection is pending.' };
    }
    if (room.currentTurnPlayerId !== playerId) {
        return { ok: false, error: 'Only the starting player can pick the color.' };
    }
    const validColors = (0, shared_1.getColorsForSide)(room.flipSide);
    if (!validColors.includes(color)) {
        return { ok: false, error: 'Invalid color selection for this side.' };
    }
    const player = findPlayerById(room, playerId);
    room.activeColor = color;
    room.mustChooseStartingColor = false;
    room.lastAction = makeActionLog('color', `${player?.name ?? 'Player'} chose ${shared_1.COLOR_LABELS[color].toUpperCase()} to start.`, color, { actorId: playerId, colorWave: true });
    room.lastActivityAt = Date.now();
    return { ok: true };
}
function finishRound(room, winner, reason, winningCard) {
    const active = getActivePlayers(room);
    const version = room.rules.gameVersion;
    let pointsAwarded = 0;
    for (const player of active) {
        if (player.id !== winner.id) {
            pointsAwarded += (0, shared_1.getHandPoints)(player.hand, version, room.flipSide);
        }
    }
    winner.score += pointsAwarded;
    winner.wins += 1;
    const matchWinner = room.rules.targetScore > 0 && winner.score >= room.rules.targetScore
        ? winner.id
        : null;
    const results = active
        .map((p) => {
        const handPoints = (0, shared_1.getHandPoints)(p.hand, version, room.flipSide);
        const isWinner = p.id === winner.id;
        return {
            playerId: p.id,
            name: p.name,
            avatarColor: p.avatarColor,
            cardsLeft: p.hand.length,
            handPoints,
            pointsEarned: isWinner ? pointsAwarded : 0,
            totalScore: p.score,
            wins: p.wins,
            isWinner,
        };
    })
        .sort((a, b) => {
        if (a.isWinner !== b.isWinner)
            return a.isWinner ? -1 : 1;
        if (b.totalScore !== a.totalScore)
            return b.totalScore - a.totalScore;
        return a.cardsLeft - b.cardsLeft;
    });
    room.phase = 'round_over';
    room.currentTurnPlayerId = null;
    room.hasDrawnThisTurn = false;
    room.mustChooseStartingColor = false;
    room.pendingChallenge = null;
    room.pendingDrawStack = 0;
    room.pendingDrawType = null;
    room.turnDeadlineAt = null;
    room.matchWinnerId = matchWinner;
    room.dosBonusDiscards = 0;
    room.dosMatchesThisTurn = 0;
    room.dosDoubleColorBonuses = 0;
    clearAllCatchFlags(room);
    room.roundSummary = {
        roundNumber: room.roundNumber,
        winnerId: winner.id,
        winnerName: winner.name,
        pointsAwarded,
        reason,
        results,
        matchWinnerId: matchWinner,
    };
    const winningFace = winningCard ? (0, shared_1.getCardFace)(winningCard, room.flipSide) : null;
    room.lastAction = makeActionLog('system', matchWinner
        ? `${winner.name} wins the round (+${pointsAwarded} pts) and wins the match!`
        : `${winner.name} wins Round ${room.roundNumber} (+${pointsAwarded} pts)!`, room.activeColor ?? undefined, winningCard
        ? {
            actorId: winner.id,
            card: winningCard,
            played: true,
            colorWave: winningFace?.color === 'wild',
        }
        : undefined);
    room.lastActivityAt = Date.now();
}
function playCard(room, playerId, cardId, chosenColor, callUnoFlag) {
    if (room.rules.gameVersion === 'dos') {
        return { ok: false, error: 'Use DOS match controls in DOS mode.' };
    }
    if (room.phase !== 'playing') {
        return { ok: false, error: 'Game is not in progress.' };
    }
    if (room.mustChooseStartingColor) {
        return { ok: false, error: 'Choose the starting color first.' };
    }
    if (room.pendingChallenge) {
        return { ok: false, error: 'Resolve the challenge first.' };
    }
    if (room.currentTurnPlayerId !== playerId) {
        return { ok: false, error: 'It is not your turn.' };
    }
    const player = findPlayerById(room, playerId);
    if (!player || player.isSpectator) {
        return { ok: false, error: 'Player not found.' };
    }
    const cardIdx = player.hand.findIndex((c) => c.id === cardId);
    if (cardIdx === -1) {
        return { ok: false, error: 'Card not found in your hand.' };
    }
    const card = player.hand[cardIdx];
    const top = getTopDiscard(room);
    if (!top || !room.activeColor) {
        return { ok: false, error: 'Discard pile is empty.' };
    }
    const side = room.flipSide;
    const face = (0, shared_1.getCardFace)(card, side);
    const validColors = (0, shared_1.getColorsForSide)(side);
    if (!(0, shared_1.canPlayCard)(card, top, room.activeColor, {
        pendingDrawStack: room.pendingDrawStack,
        pendingDrawType: room.pendingDrawType,
        rules: room.rules,
        flipSide: side,
    })) {
        return { ok: false, error: 'That card cannot be played right now.' };
    }
    let resolvedColor = room.activeColor;
    if (face.color === 'wild') {
        if (!chosenColor || !validColors.includes(chosenColor)) {
            return { ok: false, error: 'Please pick a valid color for the wild card.' };
        }
        resolvedColor = chosenColor;
    }
    else {
        resolvedColor = face.color;
    }
    const previousColor = room.activeColor;
    const attackerHadMatchingColor = player.hand.some((c) => c.id !== card.id && (0, shared_1.getCardFace)(c, side).color === previousColor);
    // Previous player's catch window closes as soon as the next player plays.
    clearAllCatchFlags(room);
    // Remove card from hand & push onto discard pile.
    player.hand.splice(cardIdx, 1);
    room.discardPile.push(card);
    room.activeColor = resolvedColor;
    room.hasDrawnThisTurn = false;
    updateCallStatusAfterPlaying(room, player, callUnoFlag);
    const unoSuffix = player.hand.length === 1 && player.calledUno ? ' — UNO!' : '';
    // Check for round win.
    if (player.hand.length === 0) {
        finishRound(room, player, 'empty_hand', card);
        return { ok: true };
    }
    const activeCount = getActivePlayers(room).length;
    const cardDesc = (0, shared_1.describeCard)(card, side);
    switch (face.value) {
        case 'skip': {
            const skippedId = getNextActivePlayerId(room, player.id, 1);
            const skipped = skippedId ? findPlayerById(room, skippedId) : undefined;
            room.currentTurnPlayerId = getNextActivePlayerId(room, player.id, 2);
            room.lastAction = makeActionLog('skip', `${player.name} played ${cardDesc} — skipped ${skipped?.name ?? 'next player'}!${unoSuffix}`, resolvedColor, {
                actorId: player.id,
                targetId: skippedId ?? undefined,
                card,
                played: true,
                skipped: true,
            });
            break;
        }
        case 'skip_everyone': {
            room.currentTurnPlayerId = player.id;
            room.lastAction = makeActionLog('skip', `${player.name} played ${cardDesc} — everyone else is skipped! Go again!${unoSuffix}`, resolvedColor, {
                actorId: player.id,
                card,
                played: true,
                skipped: true,
            });
            break;
        }
        case 'reverse': {
            room.direction = room.direction === 1 ? -1 : 1;
            if (activeCount === 2) {
                const skippedId = getNextActivePlayerId(room, player.id, 1);
                room.currentTurnPlayerId = player.id;
                room.lastAction = makeActionLog('reverse', `${player.name} played ${cardDesc} — acts as Skip!${unoSuffix}`, resolvedColor, {
                    actorId: player.id,
                    targetId: skippedId ?? undefined,
                    card,
                    played: true,
                    reversed: true,
                    skipped: true,
                });
            }
            else {
                room.currentTurnPlayerId = getNextActivePlayerId(room, player.id, 1);
                room.lastAction = makeActionLog('reverse', `${player.name} played ${cardDesc} — direction reversed!${unoSuffix}`, resolvedColor, {
                    actorId: player.id,
                    card,
                    played: true,
                    reversed: true,
                });
            }
            break;
        }
        case 'flip': {
            const nextSide = room.flipSide === 'light' ? 'dark' : 'light';
            room.flipSide = nextSide;
            const newFace = (0, shared_1.getCardFace)(card, nextSide);
            const nextSideColors = (0, shared_1.getColorsForSide)(nextSide);
            room.activeColor =
                newFace.color === 'wild'
                    ? nextSideColors[(0, crypto_1.randomInt)(nextSideColors.length)]
                    : newFace.color;
            room.pendingDrawStack = 0;
            room.pendingDrawType = null;
            room.currentTurnPlayerId = getNextActivePlayerId(room, player.id, 1);
            room.lastAction = makeActionLog('flip', `${player.name} flipped the deck to the ${nextSide.toUpperCase()} side! Color is now ${shared_1.COLOR_LABELS[room.activeColor]}.${unoSuffix}`, room.activeColor, {
                actorId: player.id,
                card,
                played: true,
                flipWave: true,
                flippedTo: nextSide,
            });
            break;
        }
        case 'draw1': {
            const victimId = getNextActivePlayerId(room, player.id, 1);
            const victim = victimId ? findPlayerById(room, victimId) : undefined;
            if (room.rules.stacking) {
                room.pendingDrawStack += 1;
                room.pendingDrawType = 'draw1';
                room.currentTurnPlayerId = victimId;
                room.lastAction = makeActionLog('draw', `${player.name} played ${cardDesc} — draw stack is now +${room.pendingDrawStack}!${unoSuffix}`, resolvedColor, { actorId: player.id, targetId: victimId ?? undefined, card, played: true });
            }
            else {
                const drawn = victim ? drawMultipleCards(room, victim, 1) : 0;
                room.currentTurnPlayerId = getNextActivePlayerId(room, player.id, 2);
                room.lastAction = makeActionLog('draw', `${player.name} played ${cardDesc} — ${victim?.name ?? 'next player'} draws 1!${unoSuffix}`, resolvedColor, {
                    actorId: player.id,
                    targetId: victimId ?? undefined,
                    drawCount: drawn,
                    card,
                    played: true,
                    penaltyDraw: drawn > 0,
                    skipped: true,
                });
            }
            break;
        }
        case 'draw2': {
            const victimId = getNextActivePlayerId(room, player.id, 1);
            const victim = victimId ? findPlayerById(room, victimId) : undefined;
            if (room.rules.stacking) {
                room.pendingDrawStack += 2;
                room.pendingDrawType = 'draw2';
                room.currentTurnPlayerId = victimId;
                room.lastAction = makeActionLog('draw', `${player.name} played ${cardDesc} — draw stack is now +${room.pendingDrawStack}!${unoSuffix}`, resolvedColor, { actorId: player.id, targetId: victimId ?? undefined, card, played: true });
            }
            else {
                const drawn = victim ? drawMultipleCards(room, victim, 2) : 0;
                room.currentTurnPlayerId = getNextActivePlayerId(room, player.id, 2);
                room.lastAction = makeActionLog('draw', `${player.name} played ${cardDesc} — ${victim?.name ?? 'next player'} draws 2!${unoSuffix}`, resolvedColor, {
                    actorId: player.id,
                    targetId: victimId ?? undefined,
                    drawCount: drawn,
                    card,
                    played: true,
                    penaltyDraw: drawn > 0,
                    skipped: true,
                });
            }
            break;
        }
        case 'draw5': {
            const victimId = getNextActivePlayerId(room, player.id, 1);
            const victim = victimId ? findPlayerById(room, victimId) : undefined;
            if (room.rules.stacking) {
                room.pendingDrawStack += 5;
                room.pendingDrawType = 'draw5';
                room.currentTurnPlayerId = victimId;
                room.lastAction = makeActionLog('draw', `${player.name} played ${cardDesc} — stack is now +${room.pendingDrawStack}!${unoSuffix}`, resolvedColor, { actorId: player.id, targetId: victimId ?? undefined, card, played: true });
            }
            else {
                const drawn = victim ? drawMultipleCards(room, victim, 5) : 0;
                room.currentTurnPlayerId = getNextActivePlayerId(room, player.id, 2);
                room.lastAction = makeActionLog('draw', `${player.name} played ${cardDesc} — ${victim?.name ?? 'next player'} draws 5!${unoSuffix}`, resolvedColor, {
                    actorId: player.id,
                    targetId: victimId ?? undefined,
                    drawCount: drawn,
                    card,
                    played: true,
                    penaltyDraw: drawn > 0,
                    skipped: true,
                });
            }
            break;
        }
        case 'wild': {
            room.currentTurnPlayerId = getNextActivePlayerId(room, player.id, 1);
            room.lastAction = makeActionLog('color', `${player.name} played Wild and chose ${shared_1.COLOR_LABELS[resolvedColor].toUpperCase()}!${unoSuffix}`, resolvedColor, {
                actorId: player.id,
                card,
                played: true,
                colorWave: true,
            });
            break;
        }
        case 'wild2': {
            const victimId = getNextActivePlayerId(room, player.id, 1);
            const victim = victimId ? findPlayerById(room, victimId) : undefined;
            if (room.rules.stacking) {
                room.pendingDrawStack += 2;
                room.pendingDrawType = 'wild2';
                room.currentTurnPlayerId = victimId;
                room.lastAction = makeActionLog('draw', `${player.name} played Wild +2 (${shared_1.COLOR_LABELS[resolvedColor].toUpperCase()}) — stack is now +${room.pendingDrawStack}!${unoSuffix}`, resolvedColor, {
                    actorId: player.id,
                    targetId: victimId ?? undefined,
                    card,
                    played: true,
                    colorWave: true,
                });
            }
            else if (room.rules.challengeWild4 && victim) {
                room.pendingChallenge = {
                    attackerId: player.id,
                    victimId: victim.id,
                    penaltyCount: 2,
                    previousColor,
                    attackerHadMatchingColor,
                    cardValue: 'wild2',
                };
                room.currentTurnPlayerId = victim.id;
                room.lastAction = makeActionLog('challenge', `${player.name} played Wild +2 (${shared_1.COLOR_LABELS[resolvedColor].toUpperCase()})! ${victim.name} may accept +2 or challenge.${unoSuffix}`, resolvedColor, {
                    actorId: player.id,
                    targetId: victim.id,
                    card,
                    played: true,
                    colorWave: true,
                });
            }
            else {
                const drawn = victim ? drawMultipleCards(room, victim, 2) : 0;
                room.currentTurnPlayerId = getNextActivePlayerId(room, player.id, 2);
                room.lastAction = makeActionLog('draw', `${player.name} played Wild +2 (${shared_1.COLOR_LABELS[resolvedColor].toUpperCase()}) — ${victim?.name ?? 'next player'} draws 2!${unoSuffix}`, resolvedColor, {
                    actorId: player.id,
                    targetId: victimId ?? undefined,
                    drawCount: drawn,
                    card,
                    played: true,
                    penaltyDraw: drawn > 0,
                    skipped: true,
                    colorWave: true,
                });
            }
            break;
        }
        case 'wild4': {
            const victimId = getNextActivePlayerId(room, player.id, 1);
            const victim = victimId ? findPlayerById(room, victimId) : undefined;
            if (room.rules.stacking) {
                room.pendingDrawStack += 4;
                room.pendingDrawType = 'wild4';
                room.currentTurnPlayerId = victimId;
                room.lastAction = makeActionLog('draw', `${player.name} played Wild +4 (${shared_1.COLOR_LABELS[resolvedColor].toUpperCase()}) — stack is now +${room.pendingDrawStack}!${unoSuffix}`, resolvedColor, {
                    actorId: player.id,
                    targetId: victimId ?? undefined,
                    card,
                    played: true,
                    colorWave: true,
                });
            }
            else if (room.rules.challengeWild4 && victim) {
                room.pendingChallenge = {
                    attackerId: player.id,
                    victimId: victim.id,
                    penaltyCount: 4,
                    previousColor,
                    attackerHadMatchingColor,
                    cardValue: 'wild4',
                };
                room.currentTurnPlayerId = victim.id;
                room.lastAction = makeActionLog('challenge', `${player.name} played Wild +4 (${shared_1.COLOR_LABELS[resolvedColor].toUpperCase()})! ${victim.name} may accept +4 or challenge.${unoSuffix}`, resolvedColor, {
                    actorId: player.id,
                    targetId: victim.id,
                    card,
                    played: true,
                    colorWave: true,
                });
            }
            else {
                const drawn = victim ? drawMultipleCards(room, victim, 4) : 0;
                room.currentTurnPlayerId = getNextActivePlayerId(room, player.id, 2);
                room.lastAction = makeActionLog('draw', `${player.name} played Wild +4 (${shared_1.COLOR_LABELS[resolvedColor].toUpperCase()}) — ${victim?.name ?? 'next player'} draws 4!${unoSuffix}`, resolvedColor, {
                    actorId: player.id,
                    targetId: victimId ?? undefined,
                    drawCount: drawn,
                    card,
                    played: true,
                    penaltyDraw: drawn > 0,
                    skipped: true,
                    colorWave: true,
                });
            }
            break;
        }
        case 'wild_color': {
            const victimId = getNextActivePlayerId(room, player.id, 1);
            const victim = victimId ? findPlayerById(room, victimId) : undefined;
            const drawn = victim ? drawUntilColor(room, victim, resolvedColor) : 0;
            room.currentTurnPlayerId = getNextActivePlayerId(room, player.id, 2);
            room.lastAction = makeActionLog('draw', `${player.name} played Wild Draw Color (${shared_1.COLOR_LABELS[resolvedColor].toUpperCase()}) — ${victim?.name ?? 'next player'} drew ${drawn} card${drawn === 1 ? '' : 's'}!${unoSuffix}`, resolvedColor, {
                actorId: player.id,
                targetId: victimId ?? undefined,
                drawCount: drawn,
                card,
                played: true,
                penaltyDraw: drawn > 0,
                skipped: true,
                colorWave: true,
            });
            break;
        }
        default: {
            room.currentTurnPlayerId = getNextActivePlayerId(room, player.id, 1);
            room.lastAction = makeActionLog('play', `${player.name} played ${cardDesc}.${unoSuffix}`, resolvedColor, {
                actorId: player.id,
                card,
                played: true,
            });
            break;
        }
    }
    room.lastActivityAt = Date.now();
    return { ok: true };
}
/* ============ DOS Actions ============ */
function refillDosCenterRow(room) {
    while (room.dosCenterRow.length < 2) {
        const next = drawOneCardFromPile(room);
        if (!next)
            break;
        room.dosCenterRow.push(next);
    }
}
function finalizeDosTurn(room, playerId) {
    const player = findPlayerById(room, playerId);
    const doubleBonuses = room.dosDoubleColorBonuses;
    let penaltyTargetId;
    let penaltyDrawn = 0;
    if (doubleBonuses > 0) {
        for (const other of getActivePlayers(room)) {
            if (other.id === playerId)
                continue;
            const d = drawMultipleCards(room, other, doubleBonuses);
            if (!penaltyTargetId && d > 0) {
                penaltyTargetId = other.id;
                penaltyDrawn = d;
            }
        }
    }
    refillDosCenterRow(room);
    room.dosBonusDiscards = 0;
    room.dosMatchesThisTurn = 0;
    room.dosDoubleColorBonuses = 0;
    room.hasDrawnThisTurn = false;
    room.currentTurnPlayerId = getNextActivePlayerId(room, playerId, 1);
    if (doubleBonuses > 0 && penaltyTargetId) {
        room.lastAction = makeActionLog('draw', `${player?.name ?? 'Player'}'s Double Color Match made every other player draw ${doubleBonuses}!`, undefined, {
            actorId: playerId,
            targetId: penaltyTargetId,
            drawCount: penaltyDrawn,
            penaltyDraw: true,
            dosMatch: 'double_color',
        });
    }
}
function dosMatch(room, playerId, centerCardId, cardIds, callDosFlag) {
    if (room.rules.gameVersion !== 'dos') {
        return { ok: false, error: 'DOS matching is only available in DOS mode.' };
    }
    if (room.phase !== 'playing') {
        return { ok: false, error: 'Game is not in progress.' };
    }
    if (room.currentTurnPlayerId !== playerId) {
        return { ok: false, error: 'It is not your turn.' };
    }
    const player = findPlayerById(room, playerId);
    if (!player || player.isSpectator) {
        return { ok: false, error: 'Player not found.' };
    }
    const centerIdx = room.dosCenterRow.findIndex((c) => c.id === centerCardId);
    if (centerIdx === -1) {
        return { ok: false, error: 'That center pile is no longer available.' };
    }
    const uniqueIds = Array.from(new Set(cardIds));
    if (uniqueIds.length < 1 || uniqueIds.length > 2) {
        return { ok: false, error: 'Select 1 or 2 cards to match a center pile.' };
    }
    const selectedCards = [];
    for (const id of uniqueIds) {
        const found = player.hand.find((c) => c.id === id);
        if (!found)
            return { ok: false, error: 'Card not found in your hand.' };
        selectedCards.push(found);
    }
    const centerCard = room.dosCenterRow[centerIdx];
    const matchKind = (0, shared_1.evaluateDosMatch)(centerCard, selectedCards);
    if (!matchKind) {
        return { ok: false, error: 'Those cards do not match that center pile.' };
    }
    clearAllCatchFlags(room);
    // Move matched cards & center pile to discard pile (for reshuffling).
    player.hand = player.hand.filter((c) => !uniqueIds.includes(c.id));
    room.dosCenterRow.splice(centerIdx, 1);
    room.discardPile.push(centerCard, ...selectedCards);
    room.dosMatchesThisTurn += 1;
    if (matchKind === 'single_color') {
        room.dosBonusDiscards += 1;
    }
    else if (matchKind === 'double_color') {
        room.dosBonusDiscards += 1;
        room.dosDoubleColorBonuses += 1;
    }
    updateCallStatusAfterPlaying(room, player, callDosFlag);
    const dosSuffix = player.hand.length === 2 && player.calledUno ? ' — DOS!' : '';
    if (player.hand.length === 0) {
        finishRound(room, player, 'empty_hand', selectedCards[0]);
        return { ok: true };
    }
    const playedText = selectedCards.map((c) => (0, shared_1.describeCard)(c)).join(' + ');
    const bonusNote = matchKind === 'double_color'
        ? ' (DOUBLE COLOR MATCH! Opponents draw 1 + bonus discard!)'
        : matchKind === 'single_color'
            ? ' (COLOR MATCH! +1 bonus discard!)'
            : matchKind === 'double'
                ? ' (Double Match!)'
                : '';
    room.lastAction = makeActionLog('match', `${player.name} matched ${(0, shared_1.describeCard)(centerCard)} with ${playedText}${bonusNote}${dosSuffix}`, centerCard.color === 'wild' ? undefined : centerCard.color, {
        actorId: player.id,
        card: selectedCards[0],
        played: true,
        colorWave: matchKind === 'single_color' || matchKind === 'double_color',
        dosMatch: matchKind,
    });
    // Auto-advance cleanly if no center piles remain and no bonus discard left.
    if (room.dosCenterRow.length === 0 && room.dosBonusDiscards === 0) {
        finalizeDosTurn(room, player.id);
    }
    room.lastActivityAt = Date.now();
    return { ok: true };
}
function dosPlaceCenter(room, playerId, cardId, callDosFlag) {
    if (room.rules.gameVersion !== 'dos') {
        return { ok: false, error: 'Only available in DOS mode.' };
    }
    if (room.phase !== 'playing') {
        return { ok: false, error: 'Game is not in progress.' };
    }
    if (room.currentTurnPlayerId !== playerId) {
        return { ok: false, error: 'It is not your turn.' };
    }
    const player = findPlayerById(room, playerId);
    if (!player || player.isSpectator) {
        return { ok: false, error: 'Player not found.' };
    }
    const cardIdx = player.hand.findIndex((c) => c.id === cardId);
    if (cardIdx === -1) {
        return { ok: false, error: 'Card not found in your hand.' };
    }
    const isBonusDiscard = room.dosBonusDiscards > 0;
    const isPostDrawPlace = !isBonusDiscard && room.dosMatchesThisTurn === 0 && room.hasDrawnThisTurn;
    if (!isBonusDiscard && !isPostDrawPlace) {
        return { ok: false, error: 'You cannot place a card in the center row right now.' };
    }
    clearAllCatchFlags(room);
    const [card] = player.hand.splice(cardIdx, 1);
    room.dosCenterRow.push(card);
    updateCallStatusAfterPlaying(room, player, callDosFlag);
    if (player.hand.length === 0) {
        finishRound(room, player, 'empty_hand', card);
        return { ok: true };
    }
    if (isBonusDiscard) {
        room.dosBonusDiscards -= 1;
        room.lastAction = makeActionLog('play', `${player.name} placed a bonus ${(0, shared_1.describeCard)(card)} in the Center Row.`, card.color === 'wild' ? undefined : card.color, { actorId: player.id, card, played: true });
        if (room.dosBonusDiscards === 0 && room.dosMatchesThisTurn > 0) {
            // Allow them to end turn or keep matching other piles.
            const remainingMatches = (0, shared_1.getDosPlayableCardIds)(player.hand, room.dosCenterRow);
            if (remainingMatches.length === 0 || room.dosCenterRow.length === 0) {
                finalizeDosTurn(room, player.id);
            }
        }
    }
    else {
        room.lastAction = makeActionLog('play', `${player.name} added ${(0, shared_1.describeCard)(card)} to the Center Row and ended their turn.`, card.color === 'wild' ? undefined : card.color, { actorId: player.id, card, played: true });
        finalizeDosTurn(room, player.id);
    }
    room.lastActivityAt = Date.now();
    return { ok: true };
}
function dosEndTurn(room, playerId) {
    if (room.rules.gameVersion !== 'dos') {
        return { ok: false, error: 'Only available in DOS mode.' };
    }
    if (room.phase !== 'playing') {
        return { ok: false, error: 'Game is not in progress.' };
    }
    if (room.currentTurnPlayerId !== playerId) {
        return { ok: false, error: 'It is not your turn.' };
    }
    if (room.dosMatchesThisTurn === 0 && !room.hasDrawnThisTurn) {
        return { ok: false, error: 'Match a center pile or draw a card first.' };
    }
    const player = findPlayerById(room, playerId);
    room.lastAction = makeActionLog('pass', `${player?.name ?? 'Player'} ended their turn.`);
    finalizeDosTurn(room, playerId);
    room.lastActivityAt = Date.now();
    return { ok: true };
}
function respondToChallenge(room, playerId, challenge) {
    if (room.phase !== 'playing' || !room.pendingChallenge) {
        return { ok: false, error: 'No challenge is pending.' };
    }
    if (room.pendingChallenge.victimId !== playerId) {
        return { ok: false, error: 'Only the targeted player can respond.' };
    }
    const pending = room.pendingChallenge;
    const attacker = findPlayerById(room, pending.attackerId);
    const victim = findPlayerById(room, pending.victimId);
    const label = pending.cardValue === 'wild2' ? 'Wild +2' : 'Wild +4';
    const failedPenalty = pending.penaltyCount + 2;
    room.pendingChallenge = null;
    if (!victim) {
        room.currentTurnPlayerId = getNextActivePlayerId(room, pending.attackerId, 1);
        room.lastActivityAt = Date.now();
        return { ok: true };
    }
    if (!challenge) {
        const drawn = drawMultipleCards(room, victim, pending.penaltyCount);
        room.currentTurnPlayerId = getNextActivePlayerId(room, victim.id, 1);
        room.lastAction = makeActionLog('draw', `${victim.name} accepted ${label} and drew ${drawn} cards.`, room.activeColor ?? undefined, { targetId: victim.id, drawCount: drawn, penaltyDraw: true, skipped: true });
    }
    else if (pending.attackerHadMatchingColor && attacker) {
        const drawn = drawMultipleCards(room, attacker, pending.penaltyCount);
        room.currentTurnPlayerId = victim.id;
        room.lastAction = makeActionLog('challenge', `${victim.name} challenged and caught ${attacker.name} bluffing! ${attacker.name} draws ${drawn} cards.`, room.activeColor ?? undefined, { actorId: victim.id, targetId: attacker.id, drawCount: drawn, penaltyDraw: true });
    }
    else {
        const drawn = drawMultipleCards(room, victim, failedPenalty);
        room.currentTurnPlayerId = getNextActivePlayerId(room, victim.id, 1);
        room.lastAction = makeActionLog('challenge', `Challenge failed! ${attacker?.name ?? 'Player'} played ${label} legally — ${victim.name} draws ${drawn} cards!`, room.activeColor ?? undefined, { actorId: victim.id, targetId: victim.id, drawCount: drawn, penaltyDraw: true, skipped: true });
    }
    room.hasDrawnThisTurn = false;
    room.lastActivityAt = Date.now();
    return { ok: true };
}
function drawCard(room, playerId) {
    if (room.phase !== 'playing') {
        return { ok: false, error: 'Game is not in progress.' };
    }
    if (room.mustChooseStartingColor) {
        return { ok: false, error: 'Choose the starting color first.' };
    }
    if (room.pendingChallenge) {
        return { ok: false, error: 'Respond to the challenge first.' };
    }
    if (room.currentTurnPlayerId !== playerId) {
        return { ok: false, error: 'It is not your turn.' };
    }
    const player = findPlayerById(room, playerId);
    if (!player || player.isSpectator) {
        return { ok: false, error: 'Player not found.' };
    }
    clearAllCatchFlags(room);
    // DOS drawing rule: draw 1 card and keep turn to try matching or place a card to center row.
    if (room.rules.gameVersion === 'dos') {
        if (room.dosMatchesThisTurn > 0) {
            return { ok: false, error: 'You already matched this turn — end your turn or keep matching.' };
        }
        if (room.hasDrawnThisTurn) {
            return { ok: false, error: 'You already drew a card this turn.' };
        }
        const card = drawOneCardFromPile(room);
        if (!card) {
            room.lastAction = makeActionLog('pass', `Draw pile is empty — ${player.name} ends their turn.`);
            finalizeDosTurn(room, player.id);
            room.lastActivityAt = Date.now();
            return { ok: true };
        }
        player.hand.push(card);
        if (player.hand.length > getCallThreshold(room)) {
            player.calledUno = false;
            player.canBeCaught = false;
        }
        room.hasDrawnThisTurn = true;
        room.lastAction = makeActionLog('draw', `${player.name} drew a card.`, undefined, { actorId: player.id, targetId: player.id, drawCount: 1 });
        room.lastActivityAt = Date.now();
        return { ok: true };
    }
    // Accepting an accumulated draw stack.
    if (room.pendingDrawStack > 0) {
        const penalty = room.pendingDrawStack;
        room.pendingDrawStack = 0;
        room.pendingDrawType = null;
        const drawn = drawMultipleCards(room, player, penalty);
        room.hasDrawnThisTurn = false;
        room.currentTurnPlayerId = getNextActivePlayerId(room, player.id, 1);
        room.lastAction = makeActionLog('draw', `${player.name} drew ${drawn} stacked cards and lost their turn.`, room.activeColor ?? undefined, { actorId: player.id, targetId: player.id, drawCount: drawn, penaltyDraw: true, skipped: true });
        room.lastActivityAt = Date.now();
        return { ok: true };
    }
    if (room.hasDrawnThisTurn) {
        return { ok: false, error: 'You already drew a card this turn.' };
    }
    const top = getTopDiscard(room);
    if (!top || !room.activeColor) {
        return { ok: false, error: 'Discard pile is empty.' };
    }
    if (room.rules.drawUntilPlayable) {
        let drawnCount = 0;
        let foundPlayable = false;
        while (drawnCount < 112) {
            const card = drawOneCardFromPile(room);
            if (!card)
                break;
            player.hand.push(card);
            drawnCount += 1;
            if ((0, shared_1.canPlayCard)(card, top, room.activeColor, {
                pendingDrawStack: 0,
                pendingDrawType: null,
                rules: room.rules,
                flipSide: room.flipSide,
            })) {
                foundPlayable = true;
                break;
            }
        }
        if (player.hand.length > getCallThreshold(room)) {
            player.calledUno = false;
            player.canBeCaught = false;
        }
        if (foundPlayable) {
            room.hasDrawnThisTurn = true;
            room.lastAction = makeActionLog('draw', `${player.name} drew ${drawnCount} card${drawnCount === 1 ? '' : 's'} until playable.`, undefined, { actorId: player.id, targetId: player.id, drawCount: drawnCount });
        }
        else {
            room.hasDrawnThisTurn = false;
            room.currentTurnPlayerId = getNextActivePlayerId(room, player.id, 1);
            room.lastAction = makeActionLog('pass', `${player.name} drew ${drawnCount} card${drawnCount === 1 ? '' : 's'} and passed (no playable card left).`, undefined, { actorId: player.id, targetId: player.id, drawCount: drawnCount });
        }
        room.lastActivityAt = Date.now();
        return { ok: true };
    }
    // Standard draw 1 rule.
    const card = drawOneCardFromPile(room);
    if (!card) {
        room.hasDrawnThisTurn = false;
        room.currentTurnPlayerId = getNextActivePlayerId(room, player.id, 1);
        room.lastAction = makeActionLog('pass', `Draw pile is empty — ${player.name} passes.`);
        room.lastActivityAt = Date.now();
        return { ok: true };
    }
    player.hand.push(card);
    if (player.hand.length > getCallThreshold(room)) {
        player.calledUno = false;
        player.canBeCaught = false;
    }
    const playable = (0, shared_1.canPlayCard)(card, top, room.activeColor, {
        pendingDrawStack: 0,
        pendingDrawType: null,
        rules: room.rules,
        flipSide: room.flipSide,
    });
    if (playable) {
        room.hasDrawnThisTurn = true;
        room.lastAction = makeActionLog('draw', `${player.name} drew a card.`, undefined, { actorId: player.id, targetId: player.id, drawCount: 1 });
    }
    else {
        room.hasDrawnThisTurn = false;
        room.currentTurnPlayerId = getNextActivePlayerId(room, player.id, 1);
        room.lastAction = makeActionLog('draw', `${player.name} drew a card and passed.`, undefined, { actorId: player.id, targetId: player.id, drawCount: 1 });
    }
    room.lastActivityAt = Date.now();
    return { ok: true };
}
function passTurn(room, playerId) {
    if (room.rules.gameVersion === 'dos') {
        return dosEndTurn(room, playerId);
    }
    if (room.phase !== 'playing') {
        return { ok: false, error: 'Game is not in progress.' };
    }
    if (room.pendingChallenge) {
        return { ok: false, error: 'Respond to the challenge first.' };
    }
    if (room.currentTurnPlayerId !== playerId) {
        return { ok: false, error: 'It is not your turn.' };
    }
    if (!room.hasDrawnThisTurn) {
        return { ok: false, error: 'Draw a card before passing.' };
    }
    const player = findPlayerById(room, playerId);
    room.hasDrawnThisTurn = false;
    room.currentTurnPlayerId = getNextActivePlayerId(room, playerId, 1);
    room.lastAction = makeActionLog('pass', `${player?.name ?? 'Player'} passed.`);
    room.lastActivityAt = Date.now();
    return { ok: true };
}
function callUno(room, playerId) {
    if (room.phase !== 'playing') {
        return { ok: false, error: 'Game is not in progress.' };
    }
    const player = findPlayerById(room, playerId);
    if (!player || player.isSpectator) {
        return { ok: false, error: 'Player not found.' };
    }
    const threshold = getCallThreshold(room);
    const word = getCallWord(room);
    const isDos = room.rules.gameVersion === 'dos';
    const canPreCall = room.currentTurnPlayerId === playerId &&
        (isDos
            ? player.hand.length === 3 || player.hand.length === 4
            : player.hand.length === threshold + 1);
    const canSaveSelf = player.hand.length === threshold;
    if (!canPreCall && !canSaveSelf) {
        return {
            ok: false,
            error: `You can only call ${word} with ${threshold} card${threshold === 1 ? '' : 's'} (or before playing down to ${threshold}).`,
        };
    }
    player.calledUno = true;
    player.canBeCaught = false;
    room.lastAction = makeActionLog('uno', `${player.name} called ${word}!`, undefined, {
        actorId: player.id,
    });
    room.lastActivityAt = Date.now();
    return { ok: true };
}
function catchUno(room, catcherId, targetPlayerId) {
    if (room.phase !== 'playing') {
        return { ok: false, error: 'Game is not in progress.' };
    }
    if (catcherId === targetPlayerId) {
        return { ok: false, error: 'You cannot catch yourself.' };
    }
    const catcher = findPlayerById(room, catcherId);
    const target = findPlayerById(room, targetPlayerId);
    if (!catcher || catcher.isSpectator || !target || target.isSpectator) {
        return { ok: false, error: 'Player not found.' };
    }
    const threshold = getCallThreshold(room);
    const word = getCallWord(room);
    if (target.hand.length !== threshold || target.calledUno || !target.canBeCaught) {
        return { ok: false, error: `${target.name} cannot be caught right now.` };
    }
    target.canBeCaught = false;
    const drawn = drawMultipleCards(room, target, 2);
    room.lastAction = makeActionLog('catch', `${catcher.name} caught ${target.name} without ${word}! ${target.name} draws ${drawn} cards.`, undefined, { actorId: catcher.id, targetId: target.id, drawCount: drawn, penaltyDraw: true });
    room.lastActivityAt = Date.now();
    return { ok: true };
}
function handleTurnTimeout(room) {
    if (room.phase !== 'playing' || !room.currentTurnPlayerId) {
        return { ok: false, error: 'No active turn.' };
    }
    const currentId = room.currentTurnPlayerId;
    const player = findPlayerById(room, currentId);
    if (room.rules.gameVersion === 'dos') {
        if (room.dosMatchesThisTurn > 0 || room.hasDrawnThisTurn) {
            return dosEndTurn(room, currentId);
        }
        const drawRes = drawCard(room, currentId);
        if (!drawRes.ok)
            return drawRes;
        if (room.phase === 'playing' && room.currentTurnPlayerId === currentId) {
            return dosEndTurn(room, currentId);
        }
        return { ok: true };
    }
    if (room.mustChooseStartingColor) {
        const colors = (0, shared_1.getColorsForSide)(room.flipSide);
        const color = colors[(0, crypto_1.randomInt)(colors.length)];
        return chooseStartingColor(room, currentId, color);
    }
    if (room.pendingChallenge) {
        return respondToChallenge(room, room.pendingChallenge.victimId, false);
    }
    if (room.pendingDrawStack > 0) {
        return drawCard(room, currentId);
    }
    if (room.hasDrawnThisTurn) {
        return passTurn(room, currentId);
    }
    const drawRes = drawCard(room, currentId);
    if (!drawRes.ok)
        return drawRes;
    if (room.phase === 'playing' && room.currentTurnPlayerId === currentId && room.hasDrawnThisTurn) {
        room.hasDrawnThisTurn = false;
        room.currentTurnPlayerId = getNextActivePlayerId(room, currentId, 1);
        room.lastAction = makeActionLog('pass', `${player?.name ?? 'Player'} ran out of time, drew a card, and passed.`, undefined, { actorId: currentId, targetId: currentId, drawCount: 1 });
    }
    return { ok: true };
}
function resetScores(room) {
    for (const player of room.players) {
        player.score = 0;
        player.wins = 0;
    }
    room.roundNumber = 0;
    room.matchWinnerId = null;
    if (room.phase === 'round_over') {
        room.phase = 'lobby';
        room.roundSummary = null;
    }
    room.lastAction = makeActionLog('system', 'Session scores were reset.');
    room.lastActivityAt = Date.now();
}
function removePlayerFromRoom(room, playerId, reason) {
    const idx = room.players.findIndex((p) => p.id === playerId);
    if (idx === -1)
        return null;
    const [removed] = room.players.splice(idx, 1);
    if (removed.disconnectTimer) {
        clearTimeout(removed.disconnectTimer);
        removed.disconnectTimer = null;
    }
    // Transfer host if the host left.
    if (removed.isHost && room.players.length > 0) {
        const nextHost = room.players.find((p) => p.connected) ?? room.players[0];
        nextHost.isHost = true;
        room.hostId = nextHost.id;
    }
    else if (room.players.length === 0) {
        room.hostId = '';
    }
    const label = reason === 'kicked'
        ? `${removed.name} was kicked from the room.`
        : reason === 'timeout'
            ? `${removed.name} disconnected and was removed.`
            : `${removed.name} left the room.`;
    if (room.phase === 'playing' && !removed.isSpectator) {
        if (removed.hand.length > 0) {
            room.drawPile = shuffle([...room.drawPile, ...removed.hand]);
            removed.hand = [];
        }
        const activeLeft = getActivePlayers(room);
        if (activeLeft.length < 2) {
            if (activeLeft.length === 1) {
                finishRound(room, activeLeft[0], 'player_left');
            }
            else {
                room.phase = 'lobby';
                room.currentTurnPlayerId = null;
            }
            room.lastActivityAt = Date.now();
            return removed;
        }
        if (room.pendingChallenge) {
            if (room.pendingChallenge.victimId === removed.id ||
                room.pendingChallenge.attackerId === removed.id) {
                const fallbackNext = activeLeft[0].id;
                room.pendingChallenge = null;
                if (room.currentTurnPlayerId === removed.id) {
                    room.currentTurnPlayerId = fallbackNext;
                }
            }
        }
        if (room.currentTurnPlayerId === removed.id) {
            room.hasDrawnThisTurn = false;
            room.mustChooseStartingColor = false;
            room.dosBonusDiscards = 0;
            room.dosMatchesThisTurn = 0;
            room.dosDoubleColorBonuses = 0;
            if (room.rules.gameVersion === 'dos') {
                refillDosCenterRow(room);
            }
            const fallbackIdx = idx % activeLeft.length;
            room.currentTurnPlayerId = activeLeft[fallbackIdx].id;
        }
    }
    room.lastAction = makeActionLog('system', label);
    room.lastActivityAt = Date.now();
    return removed;
}
function sanitizeSnapshotForPlayer(room, playerId) {
    const me = findPlayerById(room, playerId);
    const discardTop = getTopDiscard(room);
    const recentDiscards = room.discardPile.slice(-4);
    const playableCardIds = me ? getPlayableCardIds(room, me) : [];
    const isMyTurn = Boolean(me && room.phase === 'playing' && room.currentTurnPlayerId === me.id);
    const isDos = room.rules.gameVersion === 'dos';
    const pendingChallenge = room.pendingChallenge
        ? {
            attackerId: room.pendingChallenge.attackerId,
            attackerName: findPlayerById(room, room.pendingChallenge.attackerId)?.name ?? 'Player',
            victimId: room.pendingChallenge.victimId,
            victimName: findPlayerById(room, room.pendingChallenge.victimId)?.name ?? 'Player',
            penaltyCount: room.pendingChallenge.penaltyCount,
            previousColor: room.pendingChallenge.previousColor,
            cardValue: room.pendingChallenge.cardValue,
        }
        : null;
    return {
        code: room.code,
        phase: room.phase,
        gameVersion: room.rules.gameVersion,
        flipSide: room.flipSide,
        rules: room.rules,
        minPlayers: room.minPlayers,
        maxPlayers: room.maxPlayers,
        hostId: room.hostId,
        roundNumber: room.roundNumber,
        players: room.players.map((p) => ({
            id: p.id,
            name: p.name,
            avatarColor: p.avatarColor,
            isHost: p.isHost,
            connected: p.connected,
            isSpectator: p.isSpectator,
            cardCount: p.hand.length,
            score: p.score,
            wins: p.wins,
            calledUno: p.calledUno,
            canBeCaught: p.canBeCaught,
        })),
        myPlayerId: playerId,
        myHand: me ? [...me.hand] : [],
        playableCardIds,
        canDraw: Boolean(isMyTurn &&
            !me?.isSpectator &&
            !room.mustChooseStartingColor &&
            !room.pendingChallenge &&
            (isDos
                ? !room.hasDrawnThisTurn && room.dosMatchesThisTurn === 0
                : !room.hasDrawnThisTurn || room.pendingDrawStack > 0)),
        canPass: Boolean(isMyTurn &&
            !me?.isSpectator &&
            !room.mustChooseStartingColor &&
            !room.pendingChallenge &&
            !isDos &&
            room.hasDrawnThisTurn &&
            room.pendingDrawStack === 0),
        hasDrawnThisTurn: isMyTurn ? room.hasDrawnThisTurn : false,
        mustChooseStartingColor: Boolean(isMyTurn && room.mustChooseStartingColor),
        pendingChallenge,
        pendingDrawStack: room.pendingDrawStack,
        discardTop,
        recentDiscards,
        drawPileCount: room.drawPile.length,
        activeColor: room.activeColor,
        currentTurnPlayerId: room.currentTurnPlayerId,
        direction: room.direction,
        turnDeadlineAt: room.turnDeadlineAt,
        lastAction: room.lastAction,
        roundSummary: room.roundSummary,
        matchWinnerId: room.matchWinnerId,
        chat: room.chat,
        dosCenterRow: isDos ? [...room.dosCenterRow] : [],
        dosBonusDiscards: isDos && isMyTurn ? room.dosBonusDiscards : 0,
        dosMatchesThisTurn: isDos && isMyTurn ? room.dosMatchesThisTurn : 0,
        dosDoubleColorBonuses: isDos && isMyTurn ? room.dosDoubleColorBonuses : 0,
        dosCanEndTurn: Boolean(isDos &&
            isMyTurn &&
            !me?.isSpectator &&
            (room.dosMatchesThisTurn > 0 || room.hasDrawnThisTurn)),
        dosCanPlaceToCenter: Boolean(isDos &&
            isMyTurn &&
            !me?.isSpectator &&
            (room.dosBonusDiscards > 0 ||
                (room.dosMatchesThisTurn === 0 && room.hasDrawnThisTurn))),
    };
}
//# sourceMappingURL=uno-engine.js.map