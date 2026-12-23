// @ts-nocheck
// Gerado por "npm run build:vps". Não edite aqui.
import postgres from "npm:postgres@4.3.0";
function suitOf(card) {
	return "SHDC"[Math.floor(card % 52 / 13)];
}
/** 1 = Ás, 11 = Valete, 12 = Dama, 13 = Rei. */
function rankOf(card) {
	return card % 13 + 1;
}
function valueOf(card) {
	const rank = rankOf(card);
	if (rank === 1) return 15;
	return rank === 2 || rank >= 8 ? 10 : 5;
}
function shuffled(items, rnd) {
	const out = [...items];
	for (let i = out.length - 1; i > 0; i--) {
		const j = rnd(i + 1);
		[out[i], out[j]] = [out[j], out[i]];
	}
	return out;
}
function shuffledDeck(rnd) {
	return shuffled(Array.from({ length: 104 }, (_, i) => i), rnd);
}
const cryptoRandomInt = (maxExclusive) => {
	const limit = Math.floor(2 ** 32 / maxExclusive) * maxExclusive;
	const buffer = /* @__PURE__ */ new Uint32Array(1);
	do
		crypto.getRandomValues(buffer);
	while (buffer[0] >= limit);
	return buffer[0] % maxExclusive;
};
// supabase/functions/_shared/server/auth.ts
var ApiError = class extends Error {
	code;
	status;
	constructor(code, message, status = 400) {
		super(message);
		this.code = code;
		this.status = status;
	}
};
const MAX_FAILURES = 5;
const LOCK_MS = 9e5;
const ITERATIONS = 21e4;
const encoder = new TextEncoder();
const toHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
const fromHex = (hex) => Uint8Array.from(hex.match(/../g) ?? [], (h) => parseInt(h, 16));
const randomHex = (size) => toHex(crypto.getRandomValues(new Uint8Array(size)));
async function derive(pin, salt, iterations) {
	const key = await crypto.subtle.importKey("raw", encoder.encode(pin), "PBKDF2", false, ["deriveBits"]);
	const bits = await crypto.subtle.deriveBits({
		name: "PBKDF2",
		hash: "SHA-512",
		salt,
		iterations
	}, key, 256);
	return toHex(new Uint8Array(bits));
}
async function hashPin(pin) {
	const salt = randomHex(16);
	return `${ITERATIONS}$${salt}$${await derive(pin, fromHex(salt), ITERATIONS)}`;
}
async function verifyPin(pin, stored) {
	const [iterations, salt, hash] = stored.split("$");
	const actual = await derive(pin, fromHex(salt), Number(iterations));
	let diff = actual.length ^ hash.length;
	for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ hash.charCodeAt(i);
	return diff === 0;
}
async function sha256(text) {
	return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text))));
}
const cleanName = (name) => name.normalize("NFKC").trim().replace(/\s+/g, " ");
const nameKey = (name) => cleanName(name).toLowerCase();
function checkPin(pin) {
	if (pin.length < 4) throw new ApiError("PIN_TOO_SHORT", "A senha precisa de pelo menos 4 caracteres.");
	if (pin.length > 100) throw new ApiError("PIN_TOO_LONG", "Essa senha é longa demais.");
}
async function openSession(sql, playerId, name) {
	const token = randomHex(32);
	await sql.query("insert into public.buraco_sessions (token_hash, player_id) values ($1, $2)", [await sha256(token), playerId]);
	return {
		token,
		playerId,
		name
	};
}
async function register(db, input, env, now) {
	if (!env.groupCode || await sha256(input.groupCode) !== await sha256(env.groupCode)) throw new ApiError("BAD_GROUP_CODE", "O código do grupo não confere. Peça um novo link de convite.", 403);
	const name = cleanName(input.name);
	if (name.length < 2 || name.length > 20) throw new ApiError("BAD_NAME", "O nome precisa ter de 2 a 20 caracteres.");
	checkPin(input.pin);
	const [player] = await db.query(`insert into public.buraco_players (name, name_key, pin_hash, created_at) values ($1, $2, $3, $4)
     on conflict (name_key) do nothing returning id`, [
		name,
		nameKey(name),
		await hashPin(input.pin),
		now
	]);
	if (!player) throw new ApiError("NAME_TAKEN", "Esse nome já está em uso. Se é você, toque em Entrar.", 409);
	return openSession(db, player.id, name);
}
let decoy;
async function login(db, input, now) {
	const wrong = () => new ApiError("BAD_LOGIN", "Nome ou senha incorretos.", 401);
	const key = nameKey(input.name);
	if ((await db.query("select 1 from public.buraco_players where name_key = $1", [key])).length === 0) {
		await verifyPin(input.pin, await (decoy ??= hashPin("decoy")));
		throw wrong();
	}
	const [player] = await db.query(`update public.buraco_players set
       failed_attempts = case when locked_until is null then failed_attempts else 0 end + 1,
       locked_until = case when locked_until is null and failed_attempts + 1 >= $3 then $4::timestamptz end
     where name_key = $1 and (locked_until is null or locked_until <= $2::timestamptz)
     returning id, name, pin_hash`, [
		key,
		now,
		MAX_FAILURES,
		new Date(now.getTime() + LOCK_MS)
	]);
	if (!player) throw new ApiError("LOCKED", "Muitas tentativas erradas. Tente de novo em 15 minutos.", 429);
	if (!await verifyPin(input.pin, player.pin_hash)) throw wrong();
	await db.query("update public.buraco_players set failed_attempts = 0, locked_until = null where id = $1", [player.id]);
	return openSession(db, player.id, player.name);
}
async function authenticate(db, token) {
	const [row] = token ? await db.query(`select p.id as "playerId", p.name from public.buraco_sessions s join public.buraco_players p on p.id = s.player_id
       where s.token_hash = $1 and s.created_at > now() - interval '180 days'`, [await sha256(token)]) : [];
	if (!row) throw new ApiError("UNAUTHENTICATED", "Entre de novo para continuar.", 401);
	return row;
}
async function logout(db, token) {
	await db.query("delete from public.buraco_sessions where token_hash = $1", [await sha256(token)]);
}
// supabase/functions/_shared/game/melds.ts
const TOP = 14;
/** Tenta encaixar as cartas em `low..low+n-1`; no máximo um 2 cobre uma falta. */
function fit(cards, suit, low) {
	const left = [...cards];
	const slots = [];
	let wildIndex = null;
	for (let i = 0; i < cards.length; i++) {
		const rank = low + i === TOP ? 1 : low + i;
		const at = left.findIndex((c) => suitOf(c) === suit && rankOf(c) === rank);
		if (at >= 0) slots.push(left.splice(at, 1)[0]);
		else {
			if (wildIndex !== null) return null;
			wildIndex = i;
			slots.push(null);
		}
	}
	if (wildIndex !== null) {
		if (rankOf(left[0]) !== 2) return null;
		slots[wildIndex] = left[0];
	}
	return {
		low,
		cards: slots,
		wildIndex
	};
}
/** Arranjos válidos, do mais baixo ao mais alto; se algum é limpo, só os limpos. */
function arrangements(cards) {
	if (cards.length < 3) return "TOO_SHORT";
	const suits = new Set(cards.filter((c) => rankOf(c) !== 2).map(suitOf));
	if (suits.size > 1) return "MIXED_SUITS";
	if (suits.size === 0) return "NOT_SEQUENCE";
	const [suit] = suits;
	const fits = [];
	for (let low = 1; low + cards.length - 1 <= TOP; low++) {
		const found = fit(cards, suit, low);
		if (found) fits.push(found);
	}
	if (fits.length === 0) return "NOT_SEQUENCE";
	const clean = fits.filter((f) => f.wildIndex === null);
	return {
		suit,
		fits: clean.length ? clean : fits
	};
}
function buildMeld(id, cards, side = "high") {
	const found = arrangements(cards);
	if (typeof found === "string") return found;
	const chosen = side === "low" ? found.fits[0] : found.fits[found.fits.length - 1];
	return {
		id,
		suit: found.suit,
		...chosen
	};
}
function isCanasta(meld) {
	return meld.cards.length >= 7;
}
function isCleanCanasta(meld) {
	return isCanasta(meld) && meld.wildIndex === null;
}
function meldBonus(meld) {
	if (!isCanasta(meld)) return 0;
	if (meld.wildIndex !== null) return 100;
	if (meld.cards.length === TOP) return 1e3;
	return meld.cards.length === 13 ? 500 : 200;
}
// supabase/functions/_shared/game/round.ts
const teamOf = (seat) => seat % 2;
const nextSeat = (seat) => (seat + 1) % 4;
const HAND = 11;
const LAST_MORTO_MIN_STOCK = 3;
const NO_MORTO_PENALTY = 100;
const RULE_MESSAGES = {
	TOO_SHORT: "Um jogo precisa de pelo menos 3 cartas.",
	MIXED_SUITS: "O jogo precisa ser todo do mesmo naipe.",
	NOT_SEQUENCE: "Essas cartas não formam uma sequência com no máximo um curinga.",
	NOT_YOUR_TURN: "Ainda não é a sua vez.",
	WRONG_PHASE: "Essa jogada não cabe neste momento da vez.",
	CARD_NOT_IN_HAND: "Essa carta não está na sua mão.",
	PILE_EMPTY: "Não há cartas para comprar aí.",
	NOT_YOUR_MELD: "Esse jogo não é da sua dupla.",
	NEEDS_75: "Vocês estão vulneráveis: a primeira baixada precisa somar 75 pontos.",
	SAME_CARD_BACK: "Você pegou essa carta sozinha do lixo e não pode devolvê-la na mesma vez.",
	CANNOT_EMPTY_HAND: "Você ainda não pode ficar sem cartas: falta poder pegar o morto ou bater.",
	WOULD_BE_STUCK: "Assim sobraria uma carta que você não pode descartar."
};
function dealRound(starter, vulnerable, rnd) {
	const deck = shuffledDeck(rnd);
	const take = () => deck.splice(0, HAND);
	return {
		hands: [
			take(),
			take(),
			take(),
			take()
		],
		mortos: [take(), take()],
		stock: deck,
		discard: [],
		melds: [[], []],
		mortosTaken: [0, 0],
		opened: [false, false],
		vulnerable: [...vulnerable],
		turn: starter,
		starter,
		phase: "draw",
		soleDiscard: null,
		finalDiscardTurn: false,
		nextMeldId: 1,
		wentOut: null
	};
}
/** O que acontece se a mão zerar agora, baixando tudo ou descartando a última. */
function emptyHandOutcome(r, team) {
	if (r.mortos.length === 0) {
		const out = r.melds[team].some(isCleanCanasta) ? "out" : null;
		return {
			direct: out,
			discard: out
		};
	}
	if (r.mortos.length === 1 && r.stock.length < LAST_MORTO_MIN_STOCK) return {
		direct: null,
		discard: null
	};
	return {
		direct: "morto",
		discard: r.mortosTaken[team] === 0 ? "morto" : null
	};
}
/** Tira as cartas da mão, ou devolve null se alguma não estiver lá. */
function without(hand, cards) {
	const left = [...hand];
	for (const card of cards) {
		const at = left.indexOf(card);
		if (at < 0) return null;
		left.splice(at, 1);
	}
	return left;
}
function resolveEmptyHand(r, seat, outcome) {
	if (outcome === "out") {
		r.phase = "over";
		r.wentOut = seat;
	} else {
		r.hands[seat] = r.mortos.shift();
		r.mortosTaken[teamOf(seat)]++;
	}
}
/** Confere se dá para terminar a vez com a mão que sobrou e resolve a mão vazia. */
function settleAfterMeld(r, seat) {
	const hand = r.hands[seat];
	const outcome = emptyHandOutcome(r, teamOf(seat));
	if (hand.length === 0) {
		if (!outcome.direct) return "CANNOT_EMPTY_HAND";
		resolveEmptyHand(r, seat, outcome.direct);
	} else if (hand.length === 1 && (!outcome.discard || hand[0] === r.soleDiscard)) return "WOULD_BE_STUCK";
	return null;
}
function apply(r, seat, a) {
	const team = teamOf(seat);
	if (r.phase === "over") return "WRONG_PHASE";
	if (r.turn !== seat) return "NOT_YOUR_TURN";
	if (a.type === "draw" !== (r.phase === "draw")) return "WRONG_PHASE";
	switch (a.type) {
		case "draw":
			if ((a.from === "stock" ? r.stock : r.discard).length === 0) return "PILE_EMPTY";
			if (a.from === "stock") r.hands[seat].push(r.stock.pop());
			else {
				r.soleDiscard = r.discard.length === 1 ? r.discard[0] : null;
				r.hands[seat].push(...r.discard);
				r.discard = [];
			}
			r.phase = "play";
			return null;
		case "meld": {
			if (a.melds.length === 0) return "TOO_SHORT";
			const all = a.melds.flatMap((m) => m.cards);
			const left = without(r.hands[seat], all);
			if (!left) return "CARD_NOT_IN_HAND";
			for (const m of a.melds) {
				const built = buildMeld(String(r.nextMeldId++), m.cards, m.side);
				if (typeof built === "string") return built;
				r.melds[team].push(built);
			}
			const points = all.reduce((sum, card) => sum + valueOf(card), 0);
			if (r.vulnerable[team] && !r.opened[team] && points < 75) return "NEEDS_75";
			r.opened[team] = true;
			r.hands[seat] = left;
			return settleAfterMeld(r, seat);
		}
		case "extend": {
			const at = r.melds[team].findIndex((m) => m.id === a.meldId);
			if (at < 0) return "NOT_YOUR_MELD";
			if (a.cards.length === 0) return "TOO_SHORT";
			const left = without(r.hands[seat], a.cards);
			if (!left) return "CARD_NOT_IN_HAND";
			const built = buildMeld(a.meldId, [...r.melds[team][at].cards, ...a.cards], a.side);
			if (typeof built === "string") return built;
			r.melds[team][at] = built;
			r.hands[seat] = left;
			return settleAfterMeld(r, seat);
		}
		case "discard": {
			const left = without(r.hands[seat], [a.card]);
			if (!left) return "CARD_NOT_IN_HAND";
			if (a.card === r.soleDiscard) return "SAME_CARD_BACK";
			const outcome = emptyHandOutcome(r, team).discard;
			if (left.length === 0 && !outcome) return "CANNOT_EMPTY_HAND";
			r.hands[seat] = left;
			r.discard.push(a.card);
			r.soleDiscard = null;
			if (left.length === 0) resolveEmptyHand(r, seat, outcome);
			if (r.wentOut !== null) return null;
			if (r.stock.length === 0) r.stock = r.mortos.shift() ?? [];
			if (r.stock.length === 0 && r.finalDiscardTurn) r.phase = "over";
			else {
				if (r.stock.length === 0) r.finalDiscardTurn = true;
				r.turn = nextSeat(seat);
				r.phase = "draw";
			}
			return null;
		}
	}
}
/** Copia os contêineres que `apply` altera; os jogos em si são trocados, nunca editados. */
function cloneRound(r) {
	return {
		...r,
		hands: r.hands.map((h) => [...h]),
		stock: [...r.stock],
		discard: [...r.discard],
		mortos: [...r.mortos],
		melds: [[...r.melds[0]], [...r.melds[1]]],
		mortosTaken: [...r.mortosTaken],
		opened: [...r.opened]
	};
}
function applyAction(r, seat, a) {
	const round = cloneRound(r);
	const error = apply(round, seat, a);
	return error ? {
		ok: false,
		error
	} : {
		ok: true,
		round
	};
}
function scoreRound(r) {
	const sum = (cards) => cards.reduce((total, card) => total + valueOf(card), 0);
	const score = (team) => {
		const table = sum(r.melds[team].flatMap((m) => m.cards));
		const bonus = r.melds[team].reduce((total, m) => total + meldBonus(m), 0);
		const out = r.wentOut !== null && teamOf(r.wentOut) === team ? 100 : 0;
		const hand = r.wentOut === null ? 0 : sum([...r.hands[team], ...r.hands[team + 2]]);
		const morto = r.mortosTaken[team] === 0 ? NO_MORTO_PENALTY : 0;
		return {
			table,
			bonus,
			out,
			hand,
			morto,
			total: table + bonus + out - hand - morto
		};
	};
	return [score(0), score(1)];
}
// supabase/functions/_shared/game/bot.ts
/** O robô avalia jogadas reais pelas mesmas regras usadas para uma pessoa. */
function chooseBotAction(match, seat) {
	const round = match.round;
	if (round.phase === "draw") return chooseDraw(round, seat);
	const play = bestPlay(round, seat);
	if (play) return play;
	const hand = round.hands[seat];
	const discards = [...hand].sort((a, b) => keepValue(a, hand, round, seat) - keepValue(b, hand, round, seat));
	for (const card of discards) {
		const action = {
			type: "discard",
			card
		};
		if (applyAction(round, seat, action).ok) return action;
	}
	throw new Error("Robô sem descarte válido");
}
function chooseDraw(round, seat) {
	if (round.stock.length === 0) return {
		type: "draw",
		from: "discard"
	};
	const top = round.discard.at(-1);
	if (top === void 0) return {
		type: "draw",
		from: "stock"
	};
	const team = teamOf(seat);
	const hand = round.hands[seat];
	if (round.melds[team].some((meld) => typeof buildMeld(meld.id, [...meld.cards, top]) !== "string")) return {
		type: "draw",
		from: "discard"
	};
	const taken = applyAction(round, seat, {
		type: "draw",
		from: "discard"
	});
	if (taken.ok) {
		if (meldActions(taken.round.hands[seat]).some((action) => action.melds.some((meld) => meld.cards.includes(top)) && applyAction(taken.round, seat, action).ok)) return {
			type: "draw",
			from: "discard"
		};
	}
	const useful = round.discard.filter((card) => keepValue(card, [...hand, ...round.discard], round, seat) >= 20).length;
	return round.discard.length >= 3 && useful >= Math.ceil(round.discard.length / 2) ? {
		type: "draw",
		from: "discard"
	} : {
		type: "draw",
		from: "stock"
	};
}
function bestPlay(round, seat) {
	const hand = round.hands[seat];
	const team = teamOf(seat);
	let best = null;
	let bestValue = 0;
	const tryAction = (action) => {
		const result = applyAction(round, seat, action);
		if (!result.ok) return;
		const used = action.type === "extend" ? action.cards : action.type === "meld" ? action.melds.flatMap((m) => m.cards) : [];
		const before = round.melds[team];
		const after = result.round.melds[team];
		const bonus = after.reduce((n, m) => n + meldBonus(m), 0) - before.reduce((n, m) => n + meldBonus(m), 0);
		const clean = after.filter(isCleanCanasta).length - before.filter(isCleanCanasta).length;
		const wilds = used.filter((card) => rankOf(card) === 2).length;
		const value = used.reduce((n, card) => n + valueOf(card) + 4, 0) + bonus + clean * 100 - (bonus === 0 ? wilds * 25 : 0) + (result.round.mortosTaken[team] > round.mortosTaken[team] ? 250 : 0) + (result.round.wentOut !== null ? 500 : 0);
		if (value > bestValue) {
			best = action;
			bestValue = value;
		}
	};
	for (const meld of round.melds[team]) {
		const compatible = hand.filter((card) => rankOf(card) === 2 || suitOf(card) === meld.suit);
		for (const card of compatible) tryAction({
			type: "extend",
			meldId: meld.id,
			cards: [card]
		});
		for (let i = 0; i < compatible.length; i++) for (let j = i + 1; j < compatible.length; j++) tryAction({
			type: "extend",
			meldId: meld.id,
			cards: [compatible[i], compatible[j]]
		});
	}
	const melds = meldActions(hand);
	for (const action of melds) tryAction(action);
	if (round.vulnerable[team] && !round.opened[team]) {
		const candidates = [..."SHDC"].flatMap((suit) => melds.filter((action) => action.melds[0].cards.some((card) => rankOf(card) !== 2 && suitOf(card) === suit)).sort((a, b) => meldWorth(b.melds[0].cards) - meldWorth(a.melds[0].cards)).slice(0, 7));
		for (let i = 0; i < candidates.length; i++) for (let j = i + 1; j < candidates.length; j++) {
			const first = candidates[i].melds[0];
			const second = candidates[j].melds[0];
			if (!disjoint(first.cards, second.cards)) continue;
			const pair = [first, second];
			if (pair.flatMap((m) => m.cards).reduce((n, card) => n + valueOf(card), 0) >= 75) tryAction({
				type: "meld",
				melds: pair
			});
			else for (let k = j + 1; k < candidates.length; k++) {
				const third = candidates[k].melds[0];
				if (disjoint(first.cards, third.cards) && disjoint(second.cards, third.cards)) tryAction({
					type: "meld",
					melds: [...pair, third]
				});
			}
		}
	}
	return best;
}
function meldWorth(cards) {
	return cards.reduce((n, card) => n + valueOf(card), 0) + cards.length * 4;
}
function disjoint(a, b) {
	return a.every((card) => !b.includes(card));
}
/** Sequências de três ou mais cartas, inclusive uma falta coberta por um 2. */
function meldActions(hand) {
	const actions = [];
	const seen = /* @__PURE__ */ new Set();
	const wilds = hand.filter((card) => rankOf(card) === 2);
	for (const suit of "SHDC") for (let low = 1; low <= 12; low++) for (let high = low + 2; high <= 14; high++) {
		const cards = [];
		let missing = 0;
		for (let position = low; position <= high; position++) {
			const rank = position === 14 ? 1 : position;
			const card = hand.find((candidate) => suitOf(candidate) === suit && rankOf(candidate) === rank && !cards.includes(candidate));
			if (card === void 0) missing++;
			else cards.push(card);
			if (missing > 1) break;
		}
		if (missing > 1) continue;
		if (missing === 1) {
			const wild = wilds.find((card) => !cards.includes(card));
			if (wild === void 0) continue;
			cards.push(wild);
		}
		if (typeof buildMeld("bot", cards) === "string") continue;
		const key = [...cards].sort((a, b) => a - b).join(",");
		if (seen.has(key)) continue;
		seen.add(key);
		actions.push({
			type: "meld",
			melds: [{ cards }]
		});
	}
	return actions;
}
function distance(a, b) {
	return Math.min(Math.abs(a - b), Math.abs((a === 1 ? 14 : a) - b), Math.abs(a - (b === 1 ? 14 : b)));
}
function keepValue(card, hand, round, seat) {
	if (rankOf(card) === 2) return 100;
	const team = teamOf(seat);
	const ownMelds = round.melds[team];
	const enemyMelds = round.melds[1 - team];
	let value = -valueOf(card) / 3;
	for (const other of hand) {
		if (other === card || suitOf(other) !== suitOf(card)) continue;
		const gap = distance(rankOf(card), rankOf(other));
		value += gap === 1 ? 18 : gap === 2 ? 8 : 0;
	}
	if (ownMelds.some((meld) => typeof buildMeld(meld.id, [...meld.cards, card]) !== "string")) value += 35;
	if (enemyMelds.some((meld) => typeof buildMeld(meld.id, [...meld.cards, card]) !== "string")) value += 24;
	return value;
}
const VULNERABLE_SCORE = 1500;
const SUIT_SYMBOL = {
	S: "♠",
	H: "♥",
	D: "♦",
	C: "♣"
};
const RANK_LABEL = [
	"A",
	"2",
	"3",
	"4",
	"5",
	"6",
	"7",
	"8",
	"9",
	"10",
	"J",
	"Q",
	"K"
];
const rankLabel = (card) => RANK_LABEL[rankOf(card) - 1];
const suitSymbol = (card) => SUIT_SYMBOL[suitOf(card)];
const cardLabel = (card) => rankLabel(card) + suitSymbol(card);
function newMatch(rnd) {
	return {
		scores: [0, 0],
		roundNumber: 1,
		round: dealRound(rnd(4), [false, false], rnd),
		status: "playing",
		winner: null,
		history: [],
		lastMove: null,
		recentMoves: []
	};
}
/** Descrição pública: nunca diz qual carta veio do monte ou do morto. */
function describe(before, after, seat, a) {
	const team = teamOf(seat);
	let text;
	if (a.type === "draw") text = a.from === "stock" ? "comprou do monte" : `pegou o lixo (${before.discard.length} ${before.discard.length === 1 ? "carta" : "cartas"}, topo ${cardLabel(before.discard.at(-1))})`;
	else if (a.type === "meld") {
		const cards = a.melds.map((meld) => meld.cards.map(cardLabel).join(" ")).join(" · ");
		text = `${a.melds.length === 1 ? "baixou um jogo" : `baixou ${a.melds.length} jogos`}: ${cards}`;
	} else if (a.type === "extend") text = `aumentou um jogo com ${a.cards.map(cardLabel).join(" ")}`;
	else text = `descartou ${cardLabel(a.card)}`;
	if (after.wentOut !== null) text += " e bateu";
	else if (after.mortosTaken[team] > before.mortosTaken[team]) text += " e pegou o morto";
	if (after.stock.length > before.stock.length) text += ". O monte acabou e um morto virou o monte";
	else if (after.finalDiscardTurn && !before.finalDiscardTurn) text += ". A próxima vez é a última: pelo lixo";
	return text;
}
function applyMatch(m, seat, a, rnd) {
	if (a.type === "next_round") {
		if (m.status !== "round_over") return {
			ok: false,
			error: "WRONG_PHASE"
		};
		const vulnerable = m.scores.map((s) => s >= VULNERABLE_SCORE);
		const round = dealRound(nextSeat(m.round.starter), vulnerable, rnd);
		return {
			ok: true,
			match: {
				...m,
				roundNumber: m.roundNumber + 1,
				round,
				status: "playing",
				lastMove: null,
				recentMoves: []
			}
		};
	}
	const res = applyAction(m.round, seat, a);
	if (!res.ok) return res;
	const lastMove = {
		seat,
		text: describe(m.round, res.round, seat, a)
	};
	const match = {
		...m,
		round: res.round,
		lastMove,
		recentMoves: [...m.recentMoves ?? [], lastMove].slice(-20)
	};
	if (res.round.phase !== "over") return {
		ok: true,
		match
	};
	const result = scoreRound(res.round);
	const scores = [m.scores[0] + result[0].total, m.scores[1] + result[1].total];
	const finished = Math.max(...scores) >= 3e3 && scores[0] !== scores[1];
	return {
		ok: true,
		match: {
			...match,
			scores,
			history: [...m.history, result],
			status: finished ? "finished" : "round_over",
			winner: finished ? scores[0] > scores[1] ? 0 : 1 : null
		}
	};
}
// supabase/functions/_shared/table/rotation.ts
/** Quem joga a próxima partida: a dupla vencedora fica e a fila entra. */
function rotate(seats, winner, queue, online, rnd) {
	const loserSeats = winner === 0 ? [1, 3] : [0, 2];
	const losers = loserSeats.map((s) => seats[s]);
	const entering = queue.filter((id) => online.has(id)).slice(0, 2);
	if (entering.length === 0) return {
		seats,
		queue,
		draw: null
	};
	const next = [...seats];
	const waiting = queue.filter((id) => !entering.includes(id));
	if (entering.length === 1) {
		const at = rnd(2);
		next[loserSeats[at]] = entering[0];
		return {
			seats: next,
			queue: [...waiting, losers[at]],
			draw: {
				candidates: losers,
				out: losers[at]
			}
		};
	}
	next[loserSeats[0]] = entering[0];
	next[loserSeats[1]] = entering[1];
	return {
		seats: next,
		queue: [...waiting, ...shuffled(losers, rnd)],
		draw: null
	};
}
const BOT_STEP_MS = 1200;
const isBotId = (id) => id !== null && /^bot:[1-9]\d*$/.test(id);
function newTable(ownerId, name) {
	return {
		ownerId,
		members: { [ownerId]: name },
		seats: [
			ownerId,
			null,
			null,
			null
		],
		queue: [],
		phase: "lobby",
		match: null,
		lastResult: null,
		botReadyAt: null
	};
}
function ownerIsAway(t, ctx) {
	const p = ctx.presence.get(t.ownerId);
	return !p?.online && ctx.now - (p?.lastSeen ?? 0) > 3e5;
}
/** Entre os presentes, quem está conectado há mais tempo. */
function longestOnline(ids, ctx) {
	return ids.filter((id) => !isBotId(id) && ctx.presence.get(id)?.online).sort((a, b) => ctx.presence.get(a).connectedSince - ctx.presence.get(b).connectedSince)[0];
}
/** Fora de partida, a função passa adiante se o dono sumir. */
function effectiveOwner(t, ctx) {
	if (t.phase === "playing" || !ownerIsAway(t, ctx)) return t.ownerId;
	return longestOnline(Object.keys(t.members), ctx) ?? t.ownerId;
}
function canAnnul(t, actor, ctx) {
	return t.phase === "playing" && (actor === t.ownerId || t.seats.includes(actor) && ownerIsAway(t, ctx));
}
function applyTable(t, actor, cmd, ctx) {
	const fail = (error) => ({
		ok: false,
		error
	});
	const done = (over, ended) => ({
		ok: true,
		table: {
			...t,
			...over
		},
		...ended && { ended }
	});
	if (cmd.type === "join") return join(t, actor, cmd.name);
	if (!Object.hasOwn(t.members, actor)) return fail("NOT_MEMBER");
	if (cmd.type === "chat") {
		const text = cmd.text.normalize("NFC").trim();
		if (!text || [...text].length > 300) return fail("BAD_CHAT");
		const chat = t.chat ?? [];
		return done({ chat: [...chat.slice(-99), {
			seq: (chat.at(-1)?.seq ?? 0) + 1,
			playerId: actor,
			name: t.members[actor],
			text,
			at: ctx.now
		}] });
	}
	if (cmd.type === "leave") {
		if (t.phase === "playing" && t.seats.includes(actor)) return fail("MATCH_RUNNING");
		const { [actor]: _, ...members } = t.members;
		const rest = Object.keys(members);
		if (!rest.some((id) => !isBotId(id))) return done({
			members: {},
			ownerId: actor,
			seats: [
				null,
				null,
				null,
				null
			],
			queue: []
		});
		const heir = t.seats.includes(actor) ? t.queue.find((id) => ctx.presence.get(id)?.online) ?? null : null;
		return done({
			members,
			ownerId: t.ownerId === actor ? longestOnline(rest, ctx) ?? rest[0] ?? actor : t.ownerId,
			seats: t.seats.map((id) => id === actor ? heir : id),
			queue: t.queue.filter((id) => id !== actor && id !== heir)
		});
	}
	if (cmd.type === "annul") {
		if (t.phase !== "playing") return fail("NO_MATCH");
		if (!canAnnul(t, actor, ctx)) return fail("NOT_OWNER");
		return done({
			phase: "lobby",
			match: null,
			lastResult: null,
			botReadyAt: null
		}, "annulled");
	}
	if (cmd.type === "play") return play(t, actor, cmd.action, ctx);
	if (cmd.type === "bot_step") {
		if (!t.match || t.match.status !== "playing") return {
			ok: true,
			table: t
		};
		const seat = t.match.round.turn;
		const botId = t.seats[seat];
		if (!isBotId(botId) || ctx.now < (t.botReadyAt ?? 0)) return {
			ok: true,
			table: t
		};
		return play(t, botId, chooseBotAction(t.match, seat), ctx);
	}
	if (t.phase === "playing") return fail("MATCH_RUNNING");
	if (actor !== effectiveOwner(t, ctx)) return fail("NOT_OWNER");
	const ownerId = actor;
	switch (cmd.type) {
		case "arrange": {
			const chosen = cmd.seats.filter((id) => id !== null);
			if (cmd.seats.length !== 4 || new Set(chosen).size !== chosen.length || chosen.some((id) => !Object.hasOwn(t.members, id))) return fail("BAD_SEATS");
			const displaced = t.seats.filter((id) => id !== null && !chosen.includes(id));
			return done({
				ownerId,
				members: Object.fromEntries(Object.entries(t.members).filter(([id]) => !displaced.includes(id) || !isBotId(id))),
				seats: cmd.seats,
				queue: [...t.queue.filter((id) => !chosen.includes(id)), ...displaced.filter((id) => !isBotId(id))]
			});
		}
		case "shuffle": return done({
			ownerId,
			seats: shuffled(t.seats, ctx.rnd)
		});
		case "replace": {
			const next = t.queue.find((id) => ctx.presence.get(id)?.online);
			if (!next) return fail("NOBODY_WAITING");
			const old = t.seats[cmd.seat];
			return done({
				ownerId,
				members: old && isBotId(old) ? Object.fromEntries(Object.entries(t.members).filter(([id]) => id !== old)) : t.members,
				seats: t.seats.map((id, i) => i === cmd.seat ? next : id),
				queue: [...t.queue.filter((id) => id !== next), ...old && !isBotId(old) ? [old] : []]
			});
		}
		case "fill_bots": {
			if (!t.seats.includes(null)) return fail("NO_EMPTY_SEAT");
			const members = { ...t.members };
			let number = 1;
			return done({
				ownerId,
				members,
				seats: t.seats.map((id) => {
					if (id !== null) return id;
					while (Object.hasOwn(members, `bot:${number}`)) number++;
					const botId = `bot:${number}`;
					members[botId] = `Robô ${number}`;
					number++;
					return botId;
				})
			});
		}
		case "clear_bots":
			if (!t.seats.some(isBotId)) return {
				ok: true,
				table: t
			};
			return done({
				ownerId,
				members: Object.fromEntries(Object.entries(t.members).filter(([id]) => !isBotId(id))),
				seats: t.seats.map((id) => isBotId(id) ? null : id),
				queue: t.queue.filter((id) => !isBotId(id))
			});
		case "start": {
			if (!t.seats.every((id) => id !== null && (isBotId(id) || ctx.presence.get(id)?.online))) return fail("SEATS_NOT_READY");
			const match = newMatch(ctx.rnd);
			return done({
				ownerId,
				phase: "playing",
				match,
				lastResult: null,
				botReadyAt: botDue(t.seats, match, ctx.now)
			});
		}
	}
}
function join(t, actor, name) {
	if (Object.hasOwn(t.members, actor)) return {
		ok: true,
		table: t
	};
	const empty = !Object.keys(t.members).some((id) => !isBotId(id));
	const table = {
		...t,
		ownerId: empty ? actor : t.ownerId,
		members: {
			...t.members,
			[actor]: name
		}
	};
	const free = t.phase === "lobby" && t.queue.length === 0 ? t.seats.indexOf(null) : -1;
	if (free < 0) return {
		ok: true,
		table: {
			...table,
			queue: [...t.queue, actor]
		}
	};
	return {
		ok: true,
		table: {
			...table,
			seats: t.seats.map((id, i) => i === free ? actor : id)
		}
	};
}
function play(t, actor, action, ctx) {
	if (!t.match) return {
		ok: false,
		error: "NO_MATCH"
	};
	const seat = t.seats.indexOf(actor);
	if (seat < 0) return {
		ok: false,
		error: "NOT_SEATED"
	};
	const res = applyMatch(t.match, seat, action, ctx.rnd);
	if (!res.ok) return res;
	const { match } = res;
	if (match.status !== "finished") return {
		ok: true,
		table: {
			...t,
			match,
			botReadyAt: botDue(t.seats, match, ctx.now)
		}
	};
	const winner = match.winner;
	const pair = (team) => [t.seats[team], t.seats[team + 2]];
	const online = new Set([...ctx.presence].filter(([, p]) => p.online).map(([id]) => id));
	for (const id of t.seats) if (isBotId(id)) online.add(id);
	const next = rotate(t.seats, winner, t.queue, online, ctx.rnd);
	const queue = next.queue.filter((id) => !isBotId(id));
	const members = Object.fromEntries(Object.entries(t.members).filter(([id]) => !isBotId(id) || next.seats.includes(id)));
	return {
		ok: true,
		ended: "finished",
		table: {
			...t,
			phase: "lobby",
			match: null,
			botReadyAt: null,
			members,
			seats: next.seats,
			queue,
			lastResult: {
				winners: pair(winner),
				losers: pair(1 - winner),
				scores: match.scores,
				history: match.history,
				draw: next.draw,
				names: t.members,
				hands: Object.fromEntries(t.seats.map((id, seat) => [id, [...match.round.hands[seat]]]))
			}
		}
	};
}
function botDue(seats, match, now) {
	return match.status === "playing" && isBotId(seats[match.round.turn]) ? now + BOT_STEP_MS : null;
}
// supabase/functions/_shared/server/parse.ts
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const badRequest = () => new ApiError("BAD_REQUEST", "Pedido inválido. Atualize a página e tente de novo.");
function object(x) {
	if (typeof x !== "object" || x === null || Array.isArray(x)) throw badRequest();
	return x;
}
function text(x) {
	if (typeof x !== "string" || x.length > 200) throw badRequest();
	return x;
}
function uuid(x) {
	if (typeof x !== "string" || !UUID.test(x)) throw badRequest();
	return x;
}
const seatId = (x) => typeof x === "string" && isBotId(x) ? x : uuid(x);
function integer(x, min, max) {
	if (!Number.isInteger(x) || x < min || x > max) throw badRequest();
	return x;
}
function list(x, max, item) {
	if (!Array.isArray(x) || x.length > max) throw badRequest();
	return x.map(item);
}
function oneOf(x, options) {
	if (!options.includes(x)) throw badRequest();
	return x;
}
const card = (x) => integer(x, 0, 103);
const cards = (x) => list(x, 104, card);
const side = (x) => x === void 0 ? {} : { side: oneOf(x, ["low", "high"]) };
function parseAction(x) {
	const a = object(x);
	switch (a.type) {
		case "draw": return {
			type: "draw",
			from: oneOf(a.from, ["stock", "discard"])
		};
		case "meld": return {
			type: "meld",
			melds: list(a.melds, 40, (m) => {
				const meld = object(m);
				return {
					cards: cards(meld.cards),
					...side(meld.side)
				};
			})
		};
		case "extend": return {
			type: "extend",
			meldId: text(a.meldId),
			cards: cards(a.cards),
			...side(a.side)
		};
		case "discard": return {
			type: "discard",
			card: card(a.card)
		};
		case "next_round": return { type: "next_round" };
	}
	throw badRequest();
}
/** Reconstrói o comando só com campos conhecidos. O nome vem da sessão, nunca do pedido. */
function parseCommand(x, name) {
	const cmd = object(x);
	switch (cmd.type) {
		case "join": return {
			type: "join",
			name
		};
		case "leave":
		case "shuffle":
		case "fill_bots":
		case "clear_bots":
		case "bot_step":
		case "start":
		case "annul": return { type: cmd.type };
		case "arrange": return {
			type: "arrange",
			seats: list(cmd.seats, 4, (s) => s === null ? null : seatId(s))
		};
		case "replace": return {
			type: "replace",
			seat: integer(cmd.seat, 0, 3)
		};
		case "play": return {
			type: "play",
			action: parseAction(cmd.action)
		};
		case "chat":
			if (typeof cmd.text !== "string" || [...cmd.text].length > 300) throw badRequest();
			return {
				type: "chat",
				text: cmd.text
			};
	}
	throw badRequest();
}
// supabase/functions/_shared/game/view.ts
/** Monta a visão campo a campo, para que nada novo no estado vaze sem querer. */
function viewFor(m, seat) {
	const r = m.round;
	return {
		scores: m.scores,
		roundNumber: m.roundNumber,
		status: m.status,
		winner: m.winner,
		history: m.history,
		lastMove: m.lastMove,
		recentMoves: m.recentMoves ?? [],
		turn: r.turn,
		phase: r.phase,
		melds: r.melds,
		discard: r.discard,
		mortosTaken: r.mortosTaken,
		vulnerable: r.vulnerable,
		opened: r.opened,
		wentOut: r.wentOut,
		finalDiscardTurn: r.finalDiscardTurn,
		stockCount: r.stock.length,
		mortosCount: r.mortos.length,
		handCounts: r.hands.map((h) => h.length),
		hand: seat === null ? null : r.hands[seat],
		finalHands: m.status === "round_over" || m.status === "finished" ? r.hands.map((h) => [...h]) : null,
		soleDiscard: seat === r.turn ? r.soleDiscard : null
	};
}
// supabase/functions/_shared/server/store.ts
const ONLINE_MS = 25e3;
const TABLE_MESSAGES = {
	...RULE_MESSAGES,
	NOT_MEMBER: "Você ainda não entrou nesta mesa.",
	NOT_OWNER: "Só o dono da mesa pode fazer isso.",
	NOT_SEATED: "Você está assistindo a esta partida.",
	MATCH_RUNNING: "Há uma partida em andamento.",
	NO_MATCH: "Não há partida em andamento.",
	SEATS_NOT_READY: "Para começar, os quatro lugares precisam estar ocupados por quem está presente.",
	NOBODY_WAITING: "Não há ninguém presente na fila.",
	BAD_SEATS: "Essa arrumação de lugares não é válida.",
	NO_EMPTY_SEAT: "Todos os lugares já estão ocupados.",
	BAD_CHAT: "Escreva uma mensagem de até 300 caracteres."
};
const tableError = (code) => new ApiError(code, TABLE_MESSAGES[code], code === "NOT_MEMBER" ? 403 : 409);
const displayName = (id, name) => isBotId(id) ? `Robô ${id.slice(4)}` : name;
async function loadTable(sql, id, lock = false) {
	const [row] = await sql.query(`select state, version from public.buraco_tables where id = $1 ${lock ? "for update" : ""}`, [id]);
	if (!row) throw new ApiError("TABLE_NOT_FOUND", "Essa mesa não existe mais.", 404);
	return row;
}
async function touch(sql, tableId, playerId, now) {
	await sql.query(`insert into public.buraco_table_members as m (table_id, player_id, last_seen, connected_since) values ($1, $2, $3, $3)
     on conflict (table_id, player_id) do update set
       connected_since = case when m.last_seen < $4::timestamptz then excluded.last_seen else m.connected_since end,
       last_seen = excluded.last_seen`, [
		tableId,
		playerId,
		now,
		/* @__PURE__ */ new Date(now.getTime() - ONLINE_MS)
	]);
}
async function context(sql, tableId, now, rnd) {
	const rows = await sql.query("select player_id, last_seen, connected_since from public.buraco_table_members where table_id = $1", [tableId]);
	return {
		now: now.getTime(),
		rnd,
		presence: new Map(rows.map((r) => [r.player_id, {
			online: now.getTime() - r.last_seen.getTime() <= ONLINE_MS,
			lastSeen: r.last_seen.getTime(),
			connectedSince: r.connected_since.getTime()
		}]))
	};
}
function toView(id, { state: t, version }, playerId, ctx) {
	const seat = t.seats.indexOf(playerId);
	const mySeat = seat < 0 ? null : seat;
	return {
		id,
		version,
		phase: t.phase,
		ownerId: effectiveOwner(t, ctx),
		mySeat,
		members: Object.entries(t.members).map(([memberId, name]) => ({
			id: memberId,
			name: displayName(memberId, name),
			bot: isBotId(memberId),
			online: isBotId(memberId) || (ctx.presence.get(memberId)?.online ?? false)
		})),
		seats: t.seats,
		queue: t.queue,
		lastResult: t.lastResult && {
			...t.lastResult,
			names: t.lastResult.names && Object.fromEntries(Object.entries(t.lastResult.names).map(([id, name]) => [id, displayName(id, name)]))
		},
		match: t.match && viewFor(t.match, mySeat),
		canAnnul: canAnnul(t, playerId, ctx),
		botReadyAt: t.botReadyAt ?? null,
		serverNow: ctx.now,
		chat: t.chat ?? []
	};
}
async function createTable(db, actor, now) {
	return db.tx(async (sql) => {
		const [{ id }] = await sql.query("insert into public.buraco_tables (state, created_at, updated_at) values ($1, $2, $2) returning id", [newTable(actor.playerId, actor.name), now]);
		await touch(sql, id, actor.playerId, now);
		return { tableId: id };
	});
}
async function myTables(db, actor) {
	return (await db.query(`select t.id, t.state->>'phase' as phase, t.state->'members' as members
     from public.buraco_table_members m join public.buraco_tables t on t.id = m.table_id
     where m.player_id = $1 order by t.updated_at desc limit 20`, [actor.playerId])).map((r) => ({
		id: r.id,
		phase: r.phase,
		names: Object.entries(r.members).map(([id, name]) => displayName(id, name))
	}));
}
async function viewTable(db, id, actor, now, rnd) {
	const row = await loadTable(db, id);
	if (!Object.hasOwn(row.state.members, actor.playerId)) throw tableError("NOT_MEMBER");
	await touch(db, id, actor.playerId, now);
	return toView(id, row, actor.playerId, await context(db, id, now, rnd));
}
/** `changed` é a nova versão quando algo mudou, para avisar as outras telas. */
async function runCommand(db, input, actor, now, rnd) {
	const { tableId, cmd } = input;
	return db.tx(async (sql) => {
		const row = await loadTable(sql, tableId, true);
		const free = cmd.type === "join" || cmd.type === "leave" || cmd.type === "bot_step" || cmd.type === "chat";
		const [repeated] = await sql.query("select 1 from public.buraco_moves where request_id = $1 and table_id = $2 and player_id = $3", [
			input.requestId,
			tableId,
			actor.playerId
		]);
		const isMember = Object.hasOwn(row.state.members, actor.playerId);
		if (repeated && !isMember) return {
			view: null,
			changed: null
		};
		if (!isMember && cmd.type !== "join") throw tableError("NOT_MEMBER");
		await touch(sql, tableId, actor.playerId, now);
		const ctx = await context(sql, tableId, now, rnd);
		if (repeated) return {
			view: toView(tableId, row, actor.playerId, ctx),
			changed: null
		};
		if (!free && input.version !== row.version) throw new ApiError("STALE_VERSION", "A mesa mudou neste instante. Confira e tente de novo.", 409);
		const res = applyTable(row.state, actor.playerId, cmd, ctx);
		if (!res.ok) throw tableError(res.error);
		if (res.table === row.state) return {
			view: toView(tableId, row, actor.playerId, ctx),
			changed: null
		};
		const next = {
			state: res.table,
			version: row.version + 1
		};
		await sql.query("update public.buraco_tables set state = $2, version = $3, updated_at = $4 where id = $1", [
			tableId,
			next.state,
			next.version,
			now
		]);
		await sql.query("insert into public.buraco_moves (table_id, player_id, request_id, version, command, created_at) values ($1, $2, $3, $4, $5, $6)", [
			tableId,
			actor.playerId,
			input.requestId,
			next.version,
			cmd,
			now
		]);
		if (res.ended) await recordMatch(sql, tableId, row.state, next.state, res.ended, now);
		if (cmd.type === "leave") {
			await sql.query("delete from public.buraco_table_members where table_id = $1 and player_id = $2", [tableId, actor.playerId]);
			return {
				view: null,
				changed: next.version
			};
		}
		return {
			view: toView(tableId, next, actor.playerId, ctx),
			changed: next.version
		};
	});
}
async function recordMatch(sql, tableId, before, after, status, now) {
	const result = after.lastResult;
	const [a, b] = result?.scores ?? before.match.scores;
	const [{ id }] = await sql.query("insert into public.buraco_matches (table_id, status, score_a, score_b, ended_at) values ($1, $2, $3, $4, $5) returning id", [
		tableId,
		status,
		a,
		b,
		now
	]);
	for (const [seat, playerId] of before.seats.entries()) {
		if (isBotId(playerId)) continue;
		await sql.query("insert into public.buraco_match_players (match_id, player_id, team, won) values ($1, $2, $3, $4)", [
			id,
			playerId,
			seat % 2,
			result?.winners.includes(playerId) ?? false
		]);
	}
}
async function ranking(db) {
	return (await db.query(`select p.id as "playerId", p.name,
       count(ranked.id) filter (where mp.won)::int as wins,
       count(ranked.id)::int as matches
     from public.buraco_players p
     left join public.buraco_match_players mp on mp.player_id = p.id
     left join (
       select m.id
       from public.buraco_matches m
       join public.buraco_match_players participant on participant.match_id = m.id
       where m.status = 'finished'
       group by m.id
       having count(*) = 4
     ) ranked on ranked.id = mp.match_id
     group by p.id, p.name`)).map((r) => ({
		...r,
		rate: r.matches === 0 ? 0 : r.wins / r.matches
	})).sort((a, b) => b.wins - a.wins || b.rate - a.rate || a.name.localeCompare(b.name, "pt-BR"));
}
// supabase/functions/_shared/server/handler.ts
const CORS = {
	"access-control-allow-origin": "*",
	"access-control-allow-headers": "authorization, content-type",
	"access-control-allow-methods": "POST, OPTIONS"
};
const reply = (status, body) => new Response(JSON.stringify(body), {
	status,
	headers: {
		...CORS,
		"content-type": "application/json"
	}
});
function createHandler(deps) {
	const { db, groupCode, rnd } = deps;
	async function run(req) {
		const now = deps.now();
		const body = object(await req.json().catch(() => {
			throw badRequest();
		}));
		if (body.op === "register") {
			const input = {
				name: text(body.name),
				pin: text(body.pin),
				groupCode: text(body.groupCode)
			};
			return {
				...await register(db, input, { groupCode }, now),
				groupCode
			};
		}
		if (body.op === "login") return {
			...await login(db, {
				name: text(body.name),
				pin: text(body.pin)
			}, now),
			groupCode
		};
		const token = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
		const actor = await authenticate(db, token);
		switch (body.op) {
			case "logout":
				await logout(db, token);
				return null;
			case "createTable": return createTable(db, actor, now);
			case "myTables": return myTables(db, actor);
			case "ranking": return ranking(db);
			case "view": return viewTable(db, uuid(body.tableId), actor, now, rnd);
			case "command": {
				const input = {
					tableId: uuid(body.tableId),
					version: integer(body.version, 0, 2 ** 31 - 1),
					requestId: uuid(body.requestId),
					cmd: parseCommand(body.cmd, actor.name)
				};
				const { view, changed } = await runCommand(db, input, actor, now, rnd);
				if (changed !== null) await deps.notify(input.tableId, changed).catch((e) => console.warn("aviso não enviado:", e.message));
				return view;
			}
		}
		throw badRequest();
	}
	return async (req) => {
		if (req.method === "OPTIONS") return new Response(null, {
			status: 204,
			headers: CORS
		});
		try {
			return reply(200, {
				ok: true,
				data: await run(req)
			});
		} catch (e) {
			if (e instanceof ApiError) return reply(e.status, {
				ok: false,
				error: {
					code: e.code,
					message: e.message
				}
			});
			console.error(e);
			return reply(500, {
				ok: false,
				error: {
					code: "INTERNAL",
					message: "Algo deu errado. Tente de novo."
				}
			});
		}
	};
}
// supabase/functions/_shared/server/postgres.ts
/** `prepare: false` e `max_pipeline: 1` por causa do pooler de transações do Supabase. */
function postgresDb(url, options = {}) {
	const sql = postgres(url, {
		prepare: false,
		max: 3,
		max_pipeline: 1,
		idle_timeout: 20,
		...options
	});
	const wrap = (s) => ({ query: async (text, params = []) => [...await s.unsafe(text, params)] });
	return {
		...wrap(sql),
		tx: (fn) => sql.begin((s) => fn(wrap(s))),
		close: () => sql.end()
	};
}
// supabase/functions/buraco/index.ts
function env(name) {
	const value = Deno.env.get(name);
	if (!value) throw new Error(`Falta a variável ${name}`);
	return value;
}
const db = postgresDb(env("SUPABASE_DB_URL"));
Deno.serve(createHandler({
	db,
	groupCode: env("BURACO_GROUP_CODE"),
	now: () => /* @__PURE__ */ new Date(),
	rnd: cryptoRandomInt,
	notify: async (tableId, version) => {
		const sent = db.query("select realtime.send($1::jsonb, $2, $3, false)", [
			{ version },
			"versao",
			`mesa:${tableId}`
		]);
		EdgeRuntime.waitUntil(sent.catch((e) => console.warn("aviso não enviado:", e.message)));
	}
}));
